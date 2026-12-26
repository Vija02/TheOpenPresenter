/**
 * Tasks that can run for minutes. They get their own pool, so emails, crons and
 * syncs never wait behind them.
 */
export const SLOW_TASKS = [
  "capture_tracks__join",
  "capture_tracks__opus",
  "capture_track_versions__peaks",
  "cloud_connection__sync_media",
  "medias__pdf_to_images",
  "medias__transcodeAudio",
  "medias__transcodeVideoToHLS",
  "medias__transcodeVideoToMP4",
  "past_sessions__guess",
];

/** One-off data upgrades can walk every project */
export const isSlowTask = (identifier: string) =>
  SLOW_TASKS.includes(identifier) || identifier.startsWith("upgrade__");

export const concurrencyOf = (value: string | undefined) =>
  Math.max(1, Math.floor(Number(value)) || 1);
