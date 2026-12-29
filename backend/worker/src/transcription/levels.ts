import type { TrackAudio } from "./trackAudio";

/** Louder than this may be a voice, in dBFS */
export const QUIET_DB = -50;

type Queryable = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
};

const toBytes = (array: Uint8Array | Float32Array) =>
  Buffer.from(array.buffer, array.byteOffset, array.byteLength);

/** Kept until every mic has been listened to. No audio if it can't be read. */
export const saveLevels = (
  client: Queryable,
  trackId: string,
  piecesIncluded: number,
  audio: TrackAudio | null,
) =>
  client.query(
    `insert into app_private.capture_voice_levels
       (track_id, pieces_included, voice, level)
     select id, $2, $3, $4 from app_public.capture_tracks where id = $1
     on conflict (track_id) do update set
       pieces_included = excluded.pieces_included,
       voice = excluded.voice, level = excluded.level`,
    [
      trackId,
      piecesIncluded,
      audio && toBytes(audio.voice),
      audio && toBytes(audio.level),
    ],
  );

/** The waveform already shows there's nothing to listen to */
export const saveSilent = (client: Queryable, trackIds: string[]) =>
  client.query(
    `insert into app_private.capture_voice_levels
       (track_id, pieces_included, voice, level)
     select t.id, v.pieces_included, '', ''
       from app_public.capture_tracks t
       join lateral (
         select pieces_included, peak_db from app_public.capture_track_versions
          where track_id = t.id
          order by is_complete desc, created_at desc limit 1
       ) v on true
      where t.id = any($1)
        -- Unless a longer version has just arrived
        and v.peak_db <= $2
     on conflict (track_id) do update set
       pieces_included = excluded.pieces_included,
       voice = excluded.voice, level = excluded.level`,
    [trackIds, QUIET_DB],
  );

export const readLevels = async (client: Queryable, groupKey: string) => {
  const { rows } = await client.query(
    `select l.* from app_private.capture_voice_levels l
       join app_public.capture_tracks t on t.id = l.track_id
      where coalesce(t.group_id, t.id) = $1
      order by t.channels, t.id`,
    [groupKey],
  );
  return rows.map((row) => ({
    id: row.track_id as string,
    piecesIncluded: row.pieces_included as number,
    audio:
      row.voice &&
      ({
        voice: Uint8Array.from(row.voice),
        // Copied, as floats must start at a multiple of 4 bytes
        level: new Float32Array(Uint8Array.from(row.level).buffer),
      } as TrackAudio | null),
  }));
};
