// The iOS broadcast extension can't reach the page, so it signals through this
// route and we stand in for it on awareness.
// Extension: native-apps/mobile-remote/targets/broadcast
import { createHash } from "crypto";
import type { IncomingMessage, ServerResponse } from "http";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import * as Y from "yjs";

import { PluginBaseData } from "./types";

// Signal shapes match view/signaling.ts
type SdpInit = { type: string; sdp?: string };
type Candidate = {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
};
type SenderSignal = {
  role: "sender";
  sessionId: string;
  peers: Record<string, { offer?: SdpInit; candidates: Candidate[] }>;
};

type Instance = {
  data: { pluginData: PluginBaseData };
  awareness: Awareness;
};

type Stand = {
  sessionId: string;
  virtual: Awareness;
  lastSeen: number;
  detach: () => void;
};

const STALE_MS = 10_000;
// iOS doesn't tell us when the broadcast picker is dismissed
const PENDING_MS = 60_000;
const MAX_BODY = 512 * 1024;
// Each viewer costs the extension an encoder; it has about 50 MB
const MAX_VIEWERS = 6;

const instances = new Map<string, Instance>();
const stands = new Map<string, Stand>();
const pendingSince = new Map<string, { sessionId: string; since: number }>();

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const extensionUserId = (pluginId: string) =>
  `screen-share-extension:${pluginId}`;

const signalFieldKey = (pluginId: string) => `screenShare:${pluginId}`;

export const registerInstance = (pluginId: string, instance: Instance) => {
  instances.set(pluginId, instance);
  return () => {
    endStand(pluginId);
    if (instances.get(pluginId) === instance) {
      instances.delete(pluginId);
      pendingSince.delete(pluginId);
    }
  };
};

const endStand = (pluginId: string) => {
  const stand = stands.get(pluginId);
  if (!stand) return;
  stands.delete(pluginId);
  stand.detach();
};

const clearSharing = (instance: Instance, sessionId: string) => {
  const pd = instance.data.pluginData;
  if (pd.extensionShare?.sessionId === sessionId) pd.extensionShare = null;
  if (pd.sessionId === sessionId) {
    pd.isSharing = false;
    pd.sharerAwarenessUserId = null;
    pd.sessionId = null;
  }
};

const startStand = (
  pluginId: string,
  instance: Instance,
  sessionId: string,
) => {
  const virtual = new Awareness(new Y.Doc());
  // No user type, so it isn't counted as a remote or a screen
  virtual.setLocalState({ user: { id: extensionUserId(pluginId) } });
  const forward = () => {
    applyAwarenessUpdate(
      instance.awareness,
      encodeAwarenessUpdate(virtual, [virtual.clientID]),
      "screen-share-extension",
    );
  };
  // Also fires on the periodic renewal, which keeps the state from timing out
  virtual.on("update", forward);
  forward();

  const stand: Stand = {
    sessionId,
    virtual,
    lastSeen: Date.now(),
    detach: () => {
      virtual.off("update", forward);
      removeAwarenessStates(
        instance.awareness,
        [virtual.clientID],
        "screen-share-extension",
      );
      virtual.destroy();
    },
  };
  stands.set(pluginId, stand);
  return stand;
};

setInterval(() => {
  const now = Date.now();
  // Drop shares whose extension stopped calling, e.g. killed by iOS
  for (const [pluginId, stand] of stands) {
    if (now - stand.lastSeen < STALE_MS) continue;
    const instance = instances.get(pluginId);
    endStand(pluginId);
    if (instance) clearSharing(instance, stand.sessionId);
  }
  // Never started. Checks the shared state, not our stand, as a Studio's cloud
  // copy may be the one hosting it.
  for (const [pluginId, instance] of instances) {
    const pd = instance.data.pluginData;
    const ext = pd.extensionShare;
    if (!ext || (pd.isSharing && pd.sessionId === ext.sessionId)) {
      pendingSince.delete(pluginId);
      continue;
    }
    const seen = pendingSince.get(pluginId);
    if (seen?.sessionId !== ext.sessionId) {
      pendingSince.set(pluginId, { sessionId: ext.sessionId, since: now });
    } else if (now - seen.since > PENDING_MS) {
      pendingSince.delete(pluginId);
      pd.extensionShare = null;
    }
  }
}, 2_000).unref();

const readJson = (req: IncomingMessage) =>
  new Promise<any>((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });

const send = (res: ServerResponse, status: number, body: object) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
};

/**
 * POST { pluginId, sessionId, token, signal?, stop? }
 * Publishes the extension's signal and returns the output screens' answers.
 * `active: false` tells the extension to end the broadcast.
 */
export const extensionRoute = async (
  req: IncomingMessage,
  res: ServerResponse,
) => {
  if (req.method !== "POST") {
    send(res, 405, {});
    return;
  }
  let body: any;
  try {
    body = await readJson(req);
  } catch {
    send(res, 400, {});
    return;
  }
  const { pluginId, sessionId, token } = body ?? {};
  if (typeof pluginId !== "string" || typeof sessionId !== "string") {
    send(res, 400, {});
    return;
  }

  const instance = instances.get(pluginId);
  const pending = instance?.data.pluginData.extensionShare;
  if (
    !instance ||
    !pending ||
    pending.sessionId !== sessionId ||
    typeof token !== "string" ||
    pending.tokenHash !== hashToken(token)
  ) {
    if (stands.get(pluginId)?.sessionId === sessionId) endStand(pluginId);
    send(res, 200, { active: false });
    return;
  }

  if (body.stop) {
    endStand(pluginId);
    clearSharing(instance, sessionId);
    send(res, 200, { active: false });
    return;
  }

  const pd = instance.data.pluginData;
  let stand = stands.get(pluginId);
  if (stand && stand.sessionId !== sessionId) {
    endStand(pluginId);
    stand = undefined;
  }
  if (stand && !(pd.isSharing && pd.sessionId === sessionId)) {
    endStand(pluginId);
    clearSharing(instance, sessionId);
    send(res, 200, { active: false });
    return;
  }
  if (!stand) {
    stand = startStand(pluginId, instance, sessionId);
    pd.isSharing = true;
    pd.sharerAwarenessUserId = extensionUserId(pluginId);
    pd.sessionId = sessionId;
  }
  stand.lastSeen = Date.now();

  const signal = body.signal as SenderSignal | undefined;
  if (signal && signal.role === "sender" && signal.sessionId === sessionId) {
    stand.virtual.setLocalStateField(signalFieldKey(pluginId), signal);
  }

  // Output screens first, then other operators' previews
  const key = signalFieldKey(pluginId);
  const screens: object[] = [];
  const previews: object[] = [];
  for (const state of instance.awareness.getStates().values()) {
    const s = state as any;
    const viewer = s?.[key];
    if (
      s?.user?.id &&
      viewer?.role === "viewer" &&
      viewer.sessionId === sessionId
    ) {
      (s.user.type === "renderer" ? screens : previews).push({
        userId: s.user.id,
        answer: viewer.answer,
        candidates: viewer.candidates ?? [],
      });
    }
  }
  send(res, 200, {
    active: true,
    viewers: [...screens, ...previews].slice(0, MAX_VIEWERS),
  });
};
