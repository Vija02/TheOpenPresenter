import { createHash, randomBytes } from "crypto";
import { BrowserWindow } from "electron";
import { join } from "path";

import { holdDevice, releaseDevice, shareLevels } from "../audio/monitor";
import { HelperClient } from "../runtime/helper";
import { hostLabel, listSources, sourceBase } from "../screens/sources";
import { sameHost } from "../settings/host";
import { runtimeRoot } from "../settings/paths";
import { store } from "../settings/store";
import { logShell } from "../shell/log";
import { AutoRecorder, type Server } from "./engine";
import { getRules, getSessions } from "./rules";
import { registerSource, runningTakes } from "./server";

const EVERY_MS = 3000;
/** Asking who we're signed in to is slower than asking what's recording */
const SERVERS_EVERY_MS = 60_000;

let servers: { at: number; list: Server[] } | null = null;

const currentServers = async (): Promise<Server[]> => {
  if (servers && Date.now() - servers.at < SERVERS_EVERY_MS)
    return servers.list;
  const list = (await listSources()).flatMap(({ source, label }) => {
    const base = sourceBase(source);
    return base ? [{ source, base, label }] : [];
  });
  // Eg. a joined computer's page started one: asked too, so it can say why.
  // An organization's places aren't: its local copy is enough
  for (const { scope } of getSessions()) {
    if (scope.kind !== "project" || scope.source.kind !== "remote") continue;
    const host = scope.source.host;
    if (list.some((s) => sameHost(s.base, host))) continue;
    list.push({ source: scope.source, base: host, label: hostLabel(host) });
  }
  servers = { at: Date.now(), list };
  return list;
};

/** Says the project's device is this computer's, however often it pairs */
const computerId = (): string => {
  const saved = store.get<string>("autoRecordComputerId");
  if (saved) return saved;
  const id = randomBytes(16).toString("hex");
  store.set("autoRecordComputerId", id);
  return id;
};

const broadcast = () => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("autoRecord:changed");
  }
};

export const autoRecorder = new AutoRecorder({
  helperPath: () => HelperClient.binaryPath(),
  outDir: () => join(runtimeRoot(), "recordings", "audio"),
  servers: currentServers,
  runningTakes,
  registerSource,
  // A session's channels win over a saved rule's for the same take
  rules: () => [...getSessions(), ...getRules()],
  deviceKey: (deviceId) =>
    `${computerId()}:${createHash("sha256").update(deviceId).digest("hex").slice(0, 16)}`,
  hold: holdDevice,
  levels: shareLevels,
  release: releaseDevice,
  log: (level, ...args) => logShell(level, ...args),
  onChange: broadcast,
});

let timer: NodeJS.Timeout | undefined;
let started = false;

export function startAutoRecording(): void {
  if (started) return;
  started = true;
  autoRecorder.resumeUploads();
  const loop = async () => {
    try {
      await autoRecorder.tick();
    } catch (err) {
      logShell("error", "[auto-record] check failed:", err);
    }
    if (started) timer = setTimeout(() => void loop(), EVERY_MS);
  };
  void loop();
}

export function refreshAutoRecording(): void {
  servers = null;
  if (!started) return;
  autoRecorder
    .tick()
    .catch((err) => logShell("error", "[auto-record] check failed:", err));
}

export function stopAutoRecording(): Promise<void> {
  started = false;
  clearTimeout(timer);
  return autoRecorder.close();
}
