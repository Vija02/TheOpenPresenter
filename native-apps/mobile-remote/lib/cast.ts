import Constants from "expo-constants";
import { useCallback, useEffect, useRef, useState } from "react";
import { NativeModules } from "react-native";
import type * as GoogleCastModule from "react-native-google-cast";
import type { CastChannel, CastSession } from "react-native-google-cast";

import { getHandoffToken } from "./auth";
import { withRenderer } from "./externalDisplay";

/**
 * Casting to a Chromecast or Google TV. The TV opens our receiver page
 * (backend installCastReceiver.ts), which shows a /render page by itself, so
 * it keeps going when the phone locks or leaves the remote.
 */
const appId = Constants.expoConfig?.extra?.castReceiverAppId as
  | string
  | null
  | undefined;

// Needs a build with the module and a receiver ID
export const castSupported = !!appId && !!NativeModules.RNGCCastContext;

const GoogleCast: typeof GoogleCastModule | null = castSupported
  ? require("react-native-google-cast")
  : null;

const NAMESPACE = "urn:x-cast:com.theopenpresenter.render";

// A TV that never answers would otherwise stay "Connecting…"
const CONNECT_TIMEOUT_MS = 30_000;

export type CastPageState = {
  device: { name: string } | null;
  devices: { id: string; name: string }[];
  outputId: string | null;
  connecting: boolean;
};

const rendererOf = (path: string) => {
  const match = path.match(/[?&]renderer=([^&#]*)/);
  return match ? decodeURIComponent(match[1]) : null;
};

const projectOf = (path: string) => path.split("?")[0];

/**
 * @param renderBase this project's render page on the receiver's site
 *   (`${server}/render/org/project?...`), or null when it can't be cast
 */
export function useCast(renderBase: string | null) {
  const [session, setSession] = useState<CastSession | null>(null);
  const [channel, setChannel] = useState<CastChannel | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [devices, setDevices] = useState<CastPageState["devices"]>([]);
  // What we asked for, and what the receiver says it shows
  const [wanted, setWanted] = useState<string | null>(null);
  const [shownPath, setShownPath] = useState<string | null>(null);
  const signedInSession = useRef<string | null>(null);
  const lastSent = useRef<string | null>(null);

  useEffect(() => {
    if (!GoogleCast) return;
    const manager = GoogleCast.CastContext.getSessionManager();
    const subs = [
      manager.onSessionStarting(() => setConnecting(true)),
      manager.onSessionStarted((s) => {
        setConnecting(false);
        setSession(s);
      }),
      manager.onSessionResumed(setSession),
      manager.onSessionStartFailed(() => {
        setConnecting(false);
        setWanted(null);
      }),
      manager.onSessionEnded(() => {
        setConnecting(false);
        setSession(null);
        setWanted(null);
      }),
    ];
    manager.getCurrentCastSession().then((s) => s && setSession(s));

    // Listed in the page, since there's no native Cast button to open a picker
    const discovery = GoogleCast.CastContext.getDiscoveryManager();
    const list = (found: { deviceId: string; friendlyName: string }[]) =>
      setDevices(
        found.map((d) => ({ id: d.deviceId, name: d.friendlyName || "TV" })),
      );
    subs.push(discovery.onDevicesUpdated(list));
    discovery
      .getDevices()
      .then(list)
      .catch(() => {});
    // Android's start is patched in (patches/react-native-google-cast+*)
    discovery.startDiscovery().catch(() => {});

    return () => {
      subs.forEach((s) => s.remove());
      discovery.stopDiscovery().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setChannel(null);
      setDeviceName(null);
      setShownPath(null);
      lastSent.current = null;
      return;
    }
    let live = true;
    let added: CastChannel | null = null;
    session
      .getCastDevice()
      .then((d) => live && setDeviceName(d?.friendlyName || "TV"))
      .catch(() => {});
    session
      .addChannel(NAMESPACE)
      .then((ch) => {
        added = ch;
        if (!live) return void ch.remove();
        ch.onMessage((raw) => {
          let msg: any = raw;
          if (typeof raw === "string") {
            try {
              msg = JSON.parse(raw);
            } catch {
              return;
            }
          }
          if (msg?.type === "status") {
            setShownPath(typeof msg.path === "string" ? msg.path : null);
          }
        });
        setChannel(ch);
        ch.sendMessage({ type: "hello" }).catch(() => {});
      })
      .catch(() => {});
    return () => {
      live = false;
      added?.remove().catch(() => {});
    };
  }, [session]);

  useEffect(() => {
    if (!connecting || session) return;
    const timer = setTimeout(() => {
      setConnecting(false);
      setWanted(null);
      GoogleCast?.CastContext.getSessionManager()
        .endCurrentSession(true)
        .catch(() => {});
    }, CONNECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [connecting, session]);
  useEffect(() => {
    if (!channel || !session || !deviceName || !wanted || !renderBase) return;
    const url = withRenderer(renderBase, wanted, deviceName);
    const path = url.slice(url.indexOf("/render/"));
    if (path === lastSent.current) return;
    lastSent.current = path;
    (async () => {
      // Once per session; the TV stays signed in after that
      let token: string | null = null;
      if (signedInSession.current !== session.id) {
        token = await getHandoffToken();
        if (token) signedInSession.current = session.id ?? null;
      }
      await channel.sendMessage({ type: "show", path, token });
    })().catch(() => {
      lastSent.current = null;
    });
  }, [channel, session, deviceName, wanted, renderBase]);
  const start = useCallback(
    (outputId: string, deviceId?: string) => {
      if (!GoogleCast) return;
      setWanted(outputId);
      if (!session && deviceId) {
        setConnecting(true);
        GoogleCast.CastContext.getSessionManager()
          .startSession(deviceId)
          .then((found) => {
            if (!found) {
              setConnecting(false);
              setWanted(null);
            }
          })
          .catch(() => {
            setConnecting(false);
            setWanted(null);
          });
      }
    },
    [session],
  );

  const stop = useCallback(() => {
    setWanted(null);
    GoogleCast?.CastContext.getSessionManager()
      .endCurrentSession(true)
      .catch(() => {});
  }, []);

  const thisProject = renderBase
    ? projectOf(renderBase.slice(renderBase.indexOf("/render/")))
    : null;
  const state: CastPageState = {
    device: session && deviceName ? { name: deviceName } : null,
    devices,
    outputId:
      shownPath && projectOf(shownPath) === thisProject
        ? rendererOf(shownPath)
        : null,
    connecting,
  };

  return { state, start, stop };
}
