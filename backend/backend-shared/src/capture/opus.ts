import { WithPgClient } from "../types";

export const OPUS_KBPS_PER_CHANNEL = 64;

/** `{input}` and `{output}` are filled in by the caller */
export const opusArgs = (channels: number) => [
  ...["-nostats", "-loglevel", "error", "-i", "{input}", "-map", "0:a:0"],
  ...["-c:a", "libopus", "-application", "audio"],
  ...["-b:a", `${OPUS_KBPS_PER_CHANNEL * channels}k`],
  ...["-ac", String(channels), "-ar", "48000", "{output}"],
];

/** False if the version is gone or already has a copy */
export const applyOpusResult = (
  withPgClient: WithPgClient,
  versionId: string,
  outputMediaId: string,
) =>
  withPgClient(async (pg) => {
    const { rowCount } = await pg.query(
      `with dependency as (
         insert into app_public.media_dependencies (parent_media_id, child_media_id)
         select v.media_id, $2::uuid from app_public.capture_track_versions v
          where v.id = $1::uuid and v.opus_media_id is null
         on conflict do nothing
       )
       update app_public.capture_track_versions set opus_media_id = $2::uuid
        where id = $1::uuid and opus_media_id is null`,
      [versionId, outputMediaId],
    );
    return rowCount === 1;
  });
