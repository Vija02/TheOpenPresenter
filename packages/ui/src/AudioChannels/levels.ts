import { useEffect, useMemo, useState } from "react";

const CLIPPING = 0.999;
const CLIP_SHOWN_MS = 3000;
/** Even an unplugged input has some noise */
const NO_SIGNAL_MS = 3000;

export type AudioLevelEvent =
  | { event: "levels"; peaks: number[] }
  | { event: "waiting"; reason: string }
  | { event: "busy"; reason: string }
  | { event: string };

/** Starts listening to a device; returns how to stop */
export type MonitorAudio = (
  deviceId: string,
  onEvent: (event: AudioLevelEvent) => void,
  onError: (err: unknown) => void,
) => () => void;

/** `retrying` if the helper keeps trying by itself */
export type AudioProblem = { message: string; retrying: boolean };
export type AudioLevel = { peak: number; clipped: boolean; noSignal: boolean };
export type AudioLevels = {
  /** From 1 */
  subscribe: (
    channel: number,
    onLevel: (level: AudioLevel) => void,
  ) => () => void;
};

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** Levels skip React: 32 channels change 10 times a second */
export const useAudioLevels = (
  deviceId: string | null,
  monitor: MonitorAudio,
) => {
  const [problem, setProblem] = useState<AudioProblem | null>(null);
  const [allSilent, setAllSilent] = useState(false);
  const { levels, push, reset } = useMemo(createLevels, []);

  useEffect(() => {
    setProblem(null);
    setAllSilent(false);
    reset();
    if (!deviceId) return;
    return monitor(
      deviceId,
      (event) => {
        if (event.event === "levels" && "peaks" in event) {
          setAllSilent(push(event.peaks, Date.now()));
          return;
        }
        reset();
        setAllSilent(false);
        setProblem(
          "reason" in event && event.event !== "busy"
            ? { message: event.reason, retrying: event.event === "waiting" }
            : null,
        );
      },
      (err) => setProblem({ message: errorMessage(err), retrying: false }),
    );
  }, [deviceId, monitor, push, reset]);

  return { levels, problem, allSilent };
};

const createLevels = () => {
  const listeners = new Map<number, Set<(level: AudioLevel) => void>>();
  let heard: number[] = [];
  let clipped: number[] = [];

  const tell = (channel: number, level: AudioLevel) =>
    listeners.get(channel)?.forEach((listener) => listener(level));

  const levels: AudioLevels = {
    subscribe: (channel, onLevel) => {
      const set = listeners.get(channel) ?? new Set();
      listeners.set(channel, set.add(onLevel));
      return () => set.delete(onLevel);
    },
  };

  /** True if no channel has any signal */
  const push = (peaks: number[], now: number) => {
    let silent = 0;
    peaks.forEach((peak, i) => {
      if (peak > 0) heard[i] = now;
      heard[i] ??= now;
      if (peak >= CLIPPING) clipped[i] = now;
      const noSignal = now - heard[i] > NO_SIGNAL_MS;
      if (noSignal) silent++;
      tell(i + 1, {
        peak,
        noSignal,
        clipped: now - (clipped[i] ?? -Infinity) < CLIP_SHOWN_MS,
      });
    });
    return peaks.length > 0 && silent === peaks.length;
  };

  const reset = () => {
    heard = [];
    clipped = [];
    for (const channel of listeners.keys()) {
      tell(channel, { peak: 0, clipped: false, noSignal: false });
    }
  };

  return { levels, push, reset };
};
