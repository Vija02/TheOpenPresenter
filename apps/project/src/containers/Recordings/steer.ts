/** Further off than this, a jump beats catching up */
const SEEK_S = 1;
/** Closer than this, it's in step */
const IN_STEP_S = 0.02;
/** How long closing a gap takes */
const CATCH_UP_S = 2;
/** The most it plays faster or slower to catch up */
const MAX_NUDGE = 0.1;
/** Browsers refuse faster */
const MAX_RATE = 16;

/** `ahead`: how far the video is ahead of the replay, in seconds of video */
export const steer = (ahead: number, speed: number) => {
  if (Math.abs(ahead) > SEEK_S * speed) return { seek: true, rate: speed };
  if (Math.abs(ahead) < IN_STEP_S) return { seek: false, rate: speed };
  // Whole percents, so the rate isn't reset on every update
  const nudge =
    Math.round(
      100 *
        Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, ahead / speed / CATCH_UP_S)),
    ) / 100;
  return { seek: false, rate: Math.min(MAX_RATE, speed * (1 - nudge)) };
};
