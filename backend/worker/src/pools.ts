/**
 * Tasks that can run for minutes. They get their own pool, so emails, crons and
 * syncs never wait behind them.
 */
export const SLOW_TASKS = [
  "capture_tracks__compare_mics",
  "capture_tracks__detect_voice",
  "capture_tracks__join",
  "capture_tracks__opus",
  "capture_track_versions__peaks",
  "cloud_connection__sync_media",
  "medias__pdf_to_images",
  "medias__transcodeAudio",
  "medias__transcodeVideoToHLS",
  "medias__transcodeVideoToMP4",
  "past_sessions__guess",
  "projects__link_document_media",
  "recordings__claim_media",
];

/** Mostly waiting on other services */
export const EXTERNAL_TASKS = [
  "capture_tracks__transcribe",
  "medias__read_pdf",
];

export const POOLS = ["fast", "slow", "external"] as const;
export type PoolName = (typeof POOLS)[number];

export const poolOf = (identifier: string): PoolName => {
  if (EXTERNAL_TASKS.includes(identifier)) return "external";
  if (SLOW_TASKS.includes(identifier) || identifier.startsWith("upgrade__")) {
    return "slow";
  }
  return "fast";
};

export const concurrencyOf = (value: string | undefined) =>
  Math.max(1, Math.floor(Number(value)) || 1);
