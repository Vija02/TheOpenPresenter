import { useCallback, useEffect, useMemo, useState } from "react";

import type { Moment } from "../moments/moments";
import type { useReplay } from "../useReplay";

/** Going back this soon into a moment goes to the one before */
const NEAR_MS = 1_500;

export const usePlayback = (
  replay: ReturnType<typeof useReplay>,
  moments: Moment[],
  /** Off with camera video or audio: quiet on screen is when they matter */
  canSkip: boolean,
) => {
  const { send, playing, position } = replay;
  const [speed, setSpeedState] = useState(1);
  const [skipWanted, setSkipWanted] = useState(false);
  const skip = canSkip && skipWanted;

  const play = useCallback(
    (rate = speed, skipInactivity = skip) =>
      send({ type: "replay:play", speed: rate, skipInactivity }),
    [send, speed, skip],
  );
  // Camera video arrived mid-play: stop skipping, or the two drift apart
  useEffect(() => {
    if (canSkip || !skipWanted) return;
    setSkipWanted(false);
    if (playing) play(speed, false);
  }, [canSkip, skipWanted, playing, play, speed]);

  const toggle = useCallback(
    () => (playing ? send({ type: "replay:pause" }) : play()),
    [playing, play, send],
  );
  const setSpeed = (next: number) => {
    setSpeedState(next);
    if (playing) play(next);
  };
  const setSkip = (next: boolean) => {
    setSkipWanted(next);
    if (playing) play(speed, next);
  };

  const { previous, next } = useMemo(() => {
    if (position === null) return { previous: undefined, next: undefined };
    return {
      previous: moments.findLast((m) => m.at < position - NEAR_MS),
      next: moments.find((m) => m.at > position),
    };
  }, [moments, position]);

  return { speed, setSpeed, skip, setSkip, canSkip, toggle, previous, next };
};

export type Playback = ReturnType<typeof usePlayback>;
