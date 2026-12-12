import { CaptureDeviceState } from "@repo/lib";
import { logger } from "@repo/observability";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CaptureApiError, cameraApi } from "./engine/api";
import {
  CaptureSupport,
  captureEngine,
  useCaptureState,
} from "./engine/engine";

const POLL_MS = 4000;
/** Without an answer for this long, the page treats the server as unreachable */
const STALE_MS = 15_000;

export type CameraConnection = {
  state: CaptureDeviceState | null;
  /** No fresh answer from the server, so `state` may be out of date */
  stale: boolean;
  /** The server doesn't know this camera any more */
  removed: boolean;
  refresh: () => void;
};

/** What the project wants from this camera, checked every few seconds */
export const useCameraConnection = (
  credential: string | null,
): CameraConnection => {
  const [state, setState] = useState<CaptureDeviceState | null>(null);
  const [lastOk, setLastOk] = useState(Date.now());
  const [failing, setFailing] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!credential) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await cameraApi.state(credential);
        if (cancelled) return;
        setState(next);
        setLastOk(Date.now());
        setFailing(false);
        setRemoved(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof CaptureApiError && err.status === 401) {
          setRemoved(true);
        }
        setFailing(true);
      }
      setNow(Date.now());
      if (!cancelled) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [credential, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return {
    state,
    stale: failing && (!state || now - lastOk > STALE_MS),
    removed,
    refresh,
  };
};

/**
 * Records while the project records and this camera is on. Stops when the
 * recording stops; offline, it keeps going rather than lose the service.
 */
export const useCameraFollower = ({
  sourceId,
  credential,
  connection,
  support,
}: {
  sourceId: string | null;
  credential: string | null;
  connection: CameraConnection;
  support: CaptureSupport | null;
}) => {
  const { state, stale, removed } = connection;
  const recording = useCaptureState((s) => s.recording);
  const interrupted = useCaptureState((s) => s.interrupted);
  const lastStop = useCaptureState((s) => s.lastStop);
  const ready = !!sourceId && !!credential && !!support?.ok;
  const [needsTap, setNeedsTap] = useState(false);
  const starting = useRef(false);

  const begin = useCallback(
    async (target: { projectId: string; takeId: string }) => {
      if (!sourceId || !credential) return;
      if (starting.current || captureEngine.isRecording) return;
      starting.current = true;
      try {
        await captureEngine.start({ ...target, sourceId, credential });
        captureEngine.clearInterrupted(target.takeId);
        setNeedsTap(false);
      } catch (err) {
        logger.warn({ err }, "camera: couldn't start recording");
        setNeedsTap(true);
      } finally {
        starting.current = false;
      }
    },
    [sourceId, credential],
  );

  // Cut off by a crash or a closed page: offline, carry on with that recording
  const offlineResume = interrupted.find((t) => t.sourceId === sourceId);
  const takeId = (state?.isEnabled ? state.take?.id : null) ?? null;
  const hasState = !!state;

  const source =
    takeId && state && !stale
      ? { projectId: state.projectId, takeId }
      : stale && offlineResume
        ? offlineResume
        : null;
  const targetProjectId = source?.projectId ?? null;
  const targetTakeId = source?.takeId ?? null;
  // Kept the same object while the ids are, so effects don't rerun every render
  const target = useMemo(
    () =>
      targetProjectId && targetTakeId
        ? { projectId: targetProjectId, takeId: targetTakeId }
        : null,
    [targetProjectId, targetTakeId],
  );

  useEffect(() => {
    if (!ready) return;

    if (recording) {
      // What it records now could never upload
      if (removed) {
        void captureEngine.stop("stopped", {
          message: "This camera was disconnected from the project.",
        });
        return;
      }
      // Only stop on fresh news: right after a remount there's none yet
      if (hasState && !stale && recording.takeId !== takeId) {
        void captureEngine.stop("stopped");
      }
      return;
    }

    if (!target || removed) {
      setNeedsTap(false);
      return;
    }
    // Stopped by itself (camera gone, out of space): retrying alone would
    // loop. Reaching the length limit just starts the next part
    if (
      lastStop &&
      lastStop.reason !== "max_duration" &&
      lastStop.takeId === target.takeId
    ) {
      setNeedsTap(true);
      return;
    }

    // Opening the camera may need a tap; never record without permission
    void (async () => {
      const stream = useCaptureState.getState().stream;
      if (stream?.active || (await captureEngine.canOpenWithoutPrompt())) {
        await begin(target);
      } else {
        setNeedsTap(true);
      }
    })();
  }, [
    ready,
    recording,
    removed,
    hasState,
    stale,
    takeId,
    target,
    lastStop,
    begin,
  ]);

  const startHere = useCallback(async () => {
    await captureEngine.openCamera();
    if (target) await begin(target);
  }, [target, begin]);

  return { needsTap, startHere };
};

/** Turns the device's camera on for the preview, once it's allowed */
export const useCameraPreview = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) return;
    void (async () => {
      if (await captureEngine.canOpenWithoutPrompt()) {
        await captureEngine.openCamera().catch(() => {});
      }
    })();
  }, [enabled]);
};
