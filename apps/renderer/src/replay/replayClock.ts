/**
 * Plugins work out elapsed time from `Date.now()` (timers, video position),
 * so during a replay it reads the replayed moment instead of today
 */
const realNow = Date.now.bind(Date);

let anchorReplay = realNow();
let anchorReal = realNow();
let speed = 1;
let playing = false;

export const replayNow = () =>
  playing ? anchorReplay + (realNow() - anchorReal) * speed : anchorReplay;

export const setReplayClock = (
  at: number,
  isPlaying: boolean,
  rate: number,
) => {
  anchorReplay = at;
  anchorReal = realNow();
  playing = isPlaying;
  speed = rate;
};

export const installReplayClock = () => {
  Date.now = replayNow;
};
