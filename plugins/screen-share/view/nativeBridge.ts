// Screen capture through TheOpenPresenter's phone app.
// We provide signaling while the app handle the rest natively.
import { SdpInit } from "./signaling";

const MESSAGE_TYPE = "top-screen-share";

type NativeWindow = Window & {
  // "extension": iOS, where a broadcast extension sends the video itself
  __TOP_NATIVE_APP__?: { screenShare?: boolean | "extension" };
  ReactNativeWebView?: { postMessage: (data: string) => void };
  __TOP_SCREEN_SHARE__?: { receive: (msg: any) => void };
};

const win =
  typeof window !== "undefined" ? (window as NativeWindow) : undefined;

export const isNativeScreenShareAvailable = () =>
  !!win?.__TOP_NATIVE_APP__?.screenShare && !!win.ReactNativeWebView;

export const isNativeExtensionShare = () =>
  win?.__TOP_NATIVE_APP__?.screenShare === "extension";

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };
type PcListener = (msg: any) => void;

let nextId = 1;
const pending = new Map<number, Pending>();
const pcListeners = new Map<string, PcListener>();
let endedListener: (() => void) | null = null;

const ensureReceiver = () => {
  if (!win || win.__TOP_SCREEN_SHARE__) return;
  win.__TOP_SCREEN_SHARE__ = {
    receive: (msg) => {
      if (typeof msg?.id === "number") {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (!p) return;
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg.result);
      } else if (msg?.event === "ended") {
        endedListener?.();
      } else if (msg?.pcId) {
        pcListeners.get(msg.pcId)?.(msg);
      }
    },
  };
};

const call = <T = unknown>(op: string, args: object = {}): Promise<T> => {
  ensureReceiver();
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    win!.ReactNativeWebView!.postMessage(
      JSON.stringify({ type: MESSAGE_TYPE, id, op, ...args }),
    );
  });
};

// Resolves once capture runs; rejects with "cancelled" if the user declines
export const startNativeCapture = (onEnded: () => void) => {
  endedListener = onEnded;
  return call("start");
};

// The share starts once the extension first reaches the server
export const startExtensionShare = (args: {
  pluginId: string;
  sessionId: string;
  token: string;
  iceServers: RTCIceServer[];
}) => call("extension.start", args);

export const stopNativeCapture = () => {
  endedListener = null;
  call("stop").catch(() => {});
};

// The parts of a peer connection the sender needs, for browser or native
export interface SenderPC {
  readonly connectionState: RTCPeerConnectionState;
  readonly signalingState: RTCSignalingState;
  readonly hasRemoteDescription: boolean;
  createOffer(): Promise<SdpInit>;
  setAnswer(answer: SdpInit): Promise<void>;
  addCandidate(c: RTCIceCandidateInit): Promise<void>;
  close(): void;
}

type PCEvents = {
  onCandidate: (c: RTCIceCandidateInit) => void;
  onStateChange: () => void;
};

export const createBrowserPC = (
  iceServers: RTCIceServer[],
  stream: MediaStream,
  events: PCEvents,
): SenderPC => {
  const pc = new RTCPeerConnection({ iceServers });
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => {
    if (e.candidate) events.onCandidate(e.candidate.toJSON());
  };
  pc.onconnectionstatechange = events.onStateChange;
  return {
    get connectionState() {
      return pc.connectionState;
    },
    get signalingState() {
      return pc.signalingState;
    },
    get hasRemoteDescription() {
      return !!pc.remoteDescription;
    },
    createOffer: async () => {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      return { type: offer.type, sdp: offer.sdp };
    },
    setAnswer: (answer) =>
      pc.setRemoteDescription(answer as RTCSessionDescriptionInit),
    addCandidate: (c) => pc.addIceCandidate(new RTCIceCandidate(c)),
    close: () => pc.close(),
  };
};

export const createNativePC = (
  iceServers: RTCIceServer[],
  events: PCEvents,
): SenderPC => {
  const pcId = `pc-${nextId++}`;
  let connectionState: RTCPeerConnectionState = "new";
  let signalingState: RTCSignalingState = "stable";
  let hasRemoteDescription = false;
  let closed = false;

  pcListeners.set(pcId, (msg) => {
    if (msg.event === "pc.icecandidate") events.onCandidate(msg.candidate);
    else if (msg.event === "pc.state") {
      connectionState = msg.connectionState ?? connectionState;
      signalingState = msg.signalingState ?? signalingState;
      events.onStateChange();
    }
  });
  const created = call("pc.create", { pcId, iceServers });

  return {
    get connectionState() {
      return connectionState;
    },
    get signalingState() {
      return signalingState;
    },
    get hasRemoteDescription() {
      return hasRemoteDescription;
    },
    createOffer: async () => {
      await created;
      const offer = await call<SdpInit>("pc.offer", { pcId });
      if (!closed) signalingState = "have-local-offer";
      return offer;
    },
    setAnswer: async (desc) => {
      await call("pc.answer", { pcId, desc });
      hasRemoteDescription = true;
      if (!closed) signalingState = "stable";
    },
    addCandidate: async (candidate) => {
      await call("pc.candidate", { pcId, candidate });
    },
    close: () => {
      if (closed) return;
      closed = true;
      connectionState = "closed";
      signalingState = "closed";
      pcListeners.delete(pcId);
      call("pc.close", { pcId }).catch(() => {});
    },
  };
};
