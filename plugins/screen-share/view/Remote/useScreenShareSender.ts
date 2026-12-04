import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, randomBytes } from "@noble/hashes/utils";
import { isScreenRenderer } from "@repo/base-plugin/client";
import { useCallback, useEffect, useRef, useState } from "react";

import { useIceServers } from "../iceServers";
import {
  createBrowserPC,
  createNativePC,
  isNativeExtensionShare,
  isNativeScreenShareAvailable,
  startExtensionShare,
  startNativeCapture,
  stopNativeCapture,
} from "../nativeBridge";
import { usePluginAPI } from "../pluginApi";
import {
  SenderSignal,
  candidateKey,
  findViewerSignals,
  readSignals,
  signalFieldKey,
} from "../signaling";
import { SenderPeer, randomSessionId, senderSessions } from "./senderSession";

export type ViewerState = {
  userId: string;
  connectionState: RTCPeerConnectionState;
  type?: "remote" | "renderer";
};

const isDisplayMediaSupported =
  typeof navigator !== "undefined" &&
  !!navigator.mediaDevices &&
  typeof navigator.mediaDevices.getDisplayMedia === "function";

// The phone app's WebView has no getDisplayMedia, so it captures natively
const isNative = !isDisplayMediaSupported && isNativeScreenShareAvailable();
const isSupported = isDisplayMediaSupported || isNative;
const isExtension = isNative && isNativeExtensionShare();

// Extension shares this page started. Kept across reloads, which iOS does to
// backgrounded web views.
const STARTS_KEY = "top.screenShare.extensionStarts";
const extensionStarts: Record<string, string> = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(STARTS_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
const saveExtensionStarts = () => {
  try {
    sessionStorage.setItem(STARTS_KEY, JSON.stringify(extensionStarts));
  } catch {
    // Private mode
  }
};

export const useScreenShareSender = () => {
  const pluginApi = usePluginAPI();
  const pluginId = pluginApi.pluginContext.pluginId;
  const currentUserId = pluginApi.awareness.currentUserId;
  const awarenessObj = pluginApi.awareness.awarenessObj;
  const awarenessData = pluginApi.awareness.useAwarenessData();

  const mutableSceneData = pluginApi.scene.useValtioData();
  const isSharing = pluginApi.scene.useData((x) => x.pluginData.isSharing);
  const sessionId = pluginApi.scene.useData((x) => x.pluginData.sessionId);
  const sharerAwarenessUserId = pluginApi.scene.useData(
    (x) => x.pluginData.sharerAwarenessUserId,
  );
  const extensionSessionId = pluginApi.scene.useData(
    (x) => x.pluginData.extensionShare?.sessionId ?? null,
  );

  const iceServersQuery = useIceServers();

  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [viewerStates, setViewerStates] = useState<ViewerState[]>([]);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const ownsExtensionShare =
    !!extensionSessionId && extensionStarts[pluginId] === extensionSessionId;
  const extensionLive = isSharing && sessionId === extensionSessionId;
  const isSharer =
    isSharing &&
    (sharerAwarenessUserId === currentUserId ||
      (ownsExtensionShare && extensionLive));
  const sharedByOther = isSharing && !isSharer;
  const extensionPending = ownsExtensionShare && !extensionLive;

  const publish = useCallback(() => {
    const session = senderSessions[pluginId];
    awarenessObj.setLocalStateField(
      signalFieldKey(pluginId),
      session ? session.signalState : null,
    );
  }, [awarenessObj, pluginId]);

  const updateViewerStates = useCallback(() => {
    const session = senderSessions[pluginId];
    if (!session) {
      setViewerStates([]);
      return;
    }
    setViewerStates(
      Object.entries(session.peers).map(([userId, peer]) => ({
        userId,
        connectionState: peer.pc.connectionState,
        type: peer.type,
      })),
    );
  }, [pluginId]);

  // Tear down our own capture and stop advertising
  const localTeardown = useCallback(() => {
    const session = senderSessions[pluginId];
    if (session) {
      Object.values(session.peers).forEach((p) => p.pc.close());
      if (session.stream) session.stream.getTracks().forEach((t) => t.stop());
      else stopNativeCapture();
      delete senderSessions[pluginId];
    }
    setPreviewStream(null);
    setViewerStates([]);
    awarenessObj.setLocalStateField(signalFieldKey(pluginId), null);
  }, [awarenessObj, pluginId]);

  const stopShare = useCallback(() => {
    localTeardown();
    const pd = mutableSceneData.pluginData;
    // Clear the shared state only if we still own it
    if (pd.sharerAwarenessUserId === currentUserId) {
      pd.isSharing = false;
      pd.sharerAwarenessUserId = null;
      pd.sessionId = null;
    }
    // The server ends the extension's broadcast once this is gone
    const ext = pd.extensionShare;
    if (ext && extensionStarts[pluginId] === ext.sessionId) {
      pd.extensionShare = null;
      if (pd.sessionId === ext.sessionId) {
        pd.isSharing = false;
        pd.sharerAwarenessUserId = null;
        pd.sessionId = null;
      }
    }
    delete extensionStarts[pluginId];
    saveExtensionStarts();
  }, [localTeardown, mutableSceneData, currentUserId, pluginId]);

  const stopShareRef = useRef(stopShare);
  stopShareRef.current = stopShare;

  // Stop the current share even if another operator owns it
  const stopSharedScreen = useCallback(() => {
    localTeardown();
    mutableSceneData.pluginData.isSharing = false;
    mutableSceneData.pluginData.sharerAwarenessUserId = null;
    mutableSceneData.pluginData.sessionId = null;
    mutableSceneData.pluginData.extensionShare = null;
  }, [localTeardown, mutableSceneData]);

  const startShare = useCallback(async () => {
    setCaptureError(null);
    if (!isSupported) {
      setCaptureError(
        "Screen sharing isn't supported on this device or browser. Open this on a desktop browser (Chrome, Edge, or Firefox) to share your screen.",
      );
      return;
    }
    if (isExtension) {
      const iceServers = iceServersQuery.data;
      if (!iceServers) return;
      if (senderSessions[pluginId]) localTeardown();
      const extSessionId = randomSessionId();
      const token = bytesToHex(randomBytes(32));
      extensionStarts[pluginId] = extSessionId;
      saveExtensionStarts();
      mutableSceneData.pluginData.extensionShare = {
        sessionId: extSessionId,
        tokenHash: bytesToHex(sha256(token)),
      };
      try {
        await startExtensionShare({
          pluginId,
          sessionId: extSessionId,
          token,
          iceServers: iceServers as RTCIceServer[],
        });
      } catch {
        stopShareRef.current();
        setCaptureError("Could not start screen capture.");
      }
      return;
    }

    let stream: MediaStream | null = null;
    try {
      if (isNative) {
        // Drop a capture we still hold before the app replaces it
        if (senderSessions[pluginId]) localTeardown();
        await startNativeCapture(() => stopShareRef.current());
      } else {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
      }
    } catch (err) {
      const cancelled =
        err instanceof Error &&
        (err.name === "NotAllowedError" || err.message === "cancelled");
      setCaptureError(
        cancelled
          ? "Screen capture was cancelled or blocked."
          : "Could not start screen capture.",
      );
      return;
    }

    const newSessionId = randomSessionId();
    const signalState: SenderSignal = {
      role: "sender",
      sessionId: newSessionId,
      peers: {},
    };
    senderSessions[pluginId] = {
      sessionId: newSessionId,
      stream,
      peers: {},
      signalState,
    };
    setPreviewStream(stream);

    // The browser's own "Stop sharing" control ends the track.
    stream?.getVideoTracks().forEach((t) => {
      t.addEventListener("ended", () => stopShare());
    });

    // Announce over awareness first, then flip the shared state. Writing a new
    // sessionId + our own id is what overrides any operator already sharing.
    publish();
    mutableSceneData.pluginData.isSharing = true;
    mutableSceneData.pluginData.sharerAwarenessUserId = currentUserId;
    mutableSceneData.pluginData.sessionId = newSessionId;
    mutableSceneData.pluginData.extensionShare = null;
  }, [
    currentUserId,
    mutableSceneData,
    pluginId,
    publish,
    stopShare,
    localTeardown,
    iceServersQuery.data,
  ]);

  // We hold a capture but are no longer the active sharer (overridden, session
  // changed, or sharing stopped). Drop it without clobbering the new owner.
  useEffect(() => {
    const session = senderSessions[pluginId];
    if (!session) return;
    const stillOwner =
      isSharing &&
      sharerAwarenessUserId === currentUserId &&
      sessionId === session.sessionId;
    if (!stillOwner) {
      localTeardown();
    }
  }, [
    isSharing,
    sharerAwarenessUserId,
    sessionId,
    currentUserId,
    pluginId,
    localTeardown,
  ]);

  // One peer connection per viewer, reconciled against the awareness channel
  useEffect(() => {
    if (!isSharer) return;
    const session = senderSessions[pluginId];
    if (!session || session.sessionId !== sessionId) return;
    const iceServers = iceServersQuery.data;
    if (!iceServers) return;

    const flushRemoteCandidates = (
      peer: SenderPeer,
      candidates: RTCIceCandidateInit[],
    ) => {
      if (!peer.pc.hasRemoteDescription) return;
      for (const c of candidates) {
        const key = candidateKey(c);
        if (peer.addedRemoteCandidates.has(key)) continue;
        peer.addedRemoteCandidates.add(key);
        peer.pc.addCandidate(c).catch(() => {
          peer.addedRemoteCandidates.delete(key);
        });
      }
    };

    const signals = readSignals(awarenessData, pluginId);
    const viewers = findViewerSignals(signals, session.sessionId);
    const viewerIds = new Set(viewers.map((v) => v.userId));

    for (const { userId: viewerId, type, signal } of viewers) {
      let peer = session.peers[viewerId];

      if (!peer) {
        const events = {
          onCandidate: (c: RTCIceCandidateInit) => {
            session.signalState.peers[viewerId]?.candidates.push(c);
            publish();
          },
          onStateChange: () => updateViewerStates(),
        };
        const pc = session.stream
          ? createBrowserPC(
              iceServers as RTCIceServer[],
              session.stream,
              events,
            )
          : createNativePC(iceServers as RTCIceServer[], events);
        peer = {
          pc,
          addedRemoteCandidates: new Set(),
          hasRemoteAnswer: false,
          type,
        };
        session.peers[viewerId] = peer;
        session.signalState.peers[viewerId] = { candidates: [] };

        pc.createOffer()
          .then((offer) => {
            const entry = session.signalState.peers[viewerId];
            if (!entry) return;
            entry.offer = offer;
            publish();
          })
          .catch(() => {
            /* offer failed; retried on the next reconcile */
          });
      } else if (peer.type === undefined && type !== undefined) {
        peer.type = type;
      }

      // Apply the viewer's answer once.
      if (
        signal.answer &&
        !peer.hasRemoteAnswer &&
        peer.pc.signalingState === "have-local-offer"
      ) {
        peer.hasRemoteAnswer = true;
        const currentPeer = peer;
        peer.pc
          .setAnswer(signal.answer)
          .then(() => flushRemoteCandidates(currentPeer, signal.candidates))
          .catch(() => {
            currentPeer.hasRemoteAnswer = false;
          });
      }

      flushRemoteCandidates(peer, signal.candidates);
    }

    // Drop peers whose viewer disappeared.
    let changed = false;
    for (const viewerId of Object.keys(session.peers)) {
      if (!viewerIds.has(viewerId)) {
        session.peers[viewerId]!.pc.close();
        delete session.peers[viewerId];
        delete session.signalState.peers[viewerId];
        changed = true;
      }
    }
    if (changed) publish();

    updateViewerStates();
  }, [
    awarenessData,
    isSharer,
    sessionId,
    pluginId,
    iceServersQuery.data,
    publish,
    updateViewerStates,
  ]);

  // Stop the capture if the remote is torn down entirely (operator closes it).
  useEffect(() => {
    return () => {
      if (senderSessions[pluginId]) {
        stopShareRef.current();
      }
    };
  }, [pluginId]);

  // Output screens present anywhere in the project (app-level presence). Lets the
  // UI distinguish "no screen connected" from "connected but not on this scene".
  const outputScreenCount = awarenessData.filter((s: any) =>
    isScreenRenderer(s?.user),
  ).length;

  return {
    isSharer,
    isSharing,
    sharedByOther,
    previewStream,
    viewerStates,
    outputScreenCount,
    captureError,
    iceLoading: iceServersQuery.isLoading,
    isSupported,
    isNative,
    extensionPending,
    startShare,
    stopShare,
    stopSharedScreen,
  };
};
