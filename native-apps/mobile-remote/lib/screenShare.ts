import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
} from "react-native-webrtc";

// WebViews can't capture the screen. Page side: plugins/screen-share/view/nativeBridge.ts

export const SCREEN_SHARE_MESSAGE = "top-screen-share";
// iOS suspends the app in the background, so there a broadcast extension
// (targets/broadcast) sends the video and signals through the server itself
export const screenShareMode: boolean | "extension" =
  Platform.OS === "android"
    ? true
    : Platform.OS === "ios"
      ? "extension"
      : false;

const writeExtensionConfig = (config: object) => {
  const container = Object.values(Paths.appleSharedContainers)[0];
  if (!container) throw new Error("No App Group");
  const file = new File(container, "screen-share.json");
  if (!file.exists) file.create();
  file.write(JSON.stringify(config));
};

type Request = {
  type: typeof SCREEN_SHARE_MESSAGE;
  id: number;
  op: string;
  pcId?: string;
  [key: string]: any;
};

export type ScreenShareHost = {
  handle: (msg: Request) => void;
  dispose: () => void;
};

export function createScreenShareHost(
  send: (msg: object) => void,
  serverUrl: string,
  showBroadcastPicker: () => void,
): ScreenShareHost {
  let stream: MediaStream | null = null;
  const pcs = new Map<string, RTCPeerConnection>();

  const closeAll = () => {
    pcs.forEach((pc) => pc.close());
    pcs.clear();
  };

  const stop = () => {
    closeAll();
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };

  const getPc = (pcId?: string) => {
    const pc = pcId ? pcs.get(pcId) : undefined;
    if (!pc) throw new Error("Unknown peer connection");
    return pc;
  };

  const run = async (msg: Request): Promise<unknown> => {
    switch (msg.op) {
      case "extension.start": {
        if (screenShareMode !== "extension") throw new Error("unsupported");
        // The app's server, not the page's: a direct Studio link runs through
        // this app, which iOS suspends
        writeExtensionConfig({
          serverUrl,
          pluginId: msg.pluginId,
          sessionId: msg.sessionId,
          token: msg.token,
          iceServers: msg.iceServers,
        });
        showBroadcastPicker();
        return null;
      }
      case "start": {
        if (screenShareMode !== true) throw new Error("unsupported");
        stop();
        try {
          stream = await mediaDevices.getDisplayMedia({});
        } catch (e: any) {
          // A declined prompt rejects with "NotAllowedError"
          const reason = `${e?.name ?? ""} ${e?.message ?? ""}`;
          throw new Error(
            /NotAllowed/.test(reason) ? "cancelled" : reason.trim() || "failed",
          );
        }
        const current = stream;
        // Stopped from the system notification
        current.getVideoTracks().forEach((t) =>
          t.addEventListener("ended", () => {
            if (stream !== current) return;
            stop();
            send({ event: "ended" });
          }),
        );
        return null;
      }
      case "stop":
        stop();
        return null;
      case "pc.create": {
        if (!stream) throw new Error("Not sharing");
        const pcId = msg.pcId!;
        pcs.get(pcId)?.close();
        const pc = new RTCPeerConnection({ iceServers: msg.iceServers ?? [] });
        pcs.set(pcId, pc);
        const s = stream;
        s.getTracks().forEach((t) => pc.addTrack(t, s));
        pc.addEventListener("icecandidate", (e) => {
          if (e.candidate && pcs.get(pcId) === pc) {
            send({
              event: "pc.icecandidate",
              pcId,
              candidate: e.candidate.toJSON(),
            });
          }
        });
        const onState = () => {
          if (pcs.get(pcId) !== pc) return;
          send({
            event: "pc.state",
            pcId,
            connectionState: pc.connectionState,
            signalingState: pc.signalingState,
          });
        };
        pc.addEventListener("connectionstatechange", onState);
        pc.addEventListener("signalingstatechange", onState);
        return null;
      }
      case "pc.offer": {
        const pc = getPc(msg.pcId);
        const offer = await pc.createOffer({});
        await pc.setLocalDescription(offer);
        return { type: offer.type, sdp: offer.sdp };
      }
      case "pc.answer": {
        await getPc(msg.pcId).setRemoteDescription(
          new RTCSessionDescription(msg.desc),
        );
        return null;
      }
      case "pc.candidate": {
        await getPc(msg.pcId).addIceCandidate(
          new RTCIceCandidate(msg.candidate),
        );
        return null;
      }
      case "pc.close":
        pcs.get(msg.pcId!)?.close();
        pcs.delete(msg.pcId!);
        return null;
      default:
        throw new Error(`Unknown op ${msg.op}`);
    }
  };

  return {
    handle: (msg) => {
      run(msg).then(
        (result) => send({ id: msg.id, result }),
        (e) => send({ id: msg.id, error: e?.message ?? String(e) }),
      );
    },
    dispose: stop,
  };
}
