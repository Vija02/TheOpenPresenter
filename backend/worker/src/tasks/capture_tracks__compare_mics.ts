import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

import { compareMics } from "../transcription/compareMics";
import { readLevels } from "../transcription/levels";

const NOTHING = { voice: new Uint8Array(), level: new Float32Array() };

/** Compares the mics of a recording, once they've all been listened to */
const task: Task = async (inPayload, { withPgClient }) => {
  const { groupKey } = inPayload as { groupKey: string };
  const tracks = await withPgClient((client) => readLevels(client, groupKey));
  if (!tracks.length) return;
  const unreadable = tracks.filter((track) => !track.audio).length;
  // More likely our fault than every mic's
  if (unreadable === tracks.length) {
    throw new Error("capture voices: no track can be read");
  }
  const found = compareMics(tracks.map((track) => track.audio ?? NOTHING));

  await withPgClient(async (client) => {
    await client.query("begin");
    try {
      for (const [i, track] of tracks.entries()) {
        const { result, parts } = found[i]!;
        // Takes its earlier parts and lines with it
        await client.query(
          `delete from app_private.capture_voice_checks where track_id = $1`,
          [track.id],
        );
        const { rowCount } = await client.query(
          `insert into app_private.capture_voice_checks
             (track_id, result, pieces_included)
           select id, $2, $3 from app_public.capture_tracks where id = $1`,
          [track.id, track.audio ? result : "unreadable", track.piecesIncluded],
        );
        // Deleted meanwhile
        if (!rowCount || !parts.length) continue;
        await client.query(
          `insert into app_private.capture_voice_parts (track_id, start_ms, end_ms)
           select $1, * from unnest($2::int[], $3::int[])`,
          [track.id, parts.map((p) => p.startMs), parts.map((p) => p.endMs)],
        );
        await client.query(
          `select graphile_worker.add_job(
             'capture_tracks__transcribe', json_build_object('trackId', $1::text),
             job_key := 'capture_transcribe:' || $1::text,
             priority := 20, max_attempts := 10
           )`,
          [track.id],
        );
      }
      await client.query(
        `delete from app_private.capture_voice_levels where track_id = any($1)`,
        [tracks.map((track) => track.id)],
      );
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  });
  logger.info(
    {
      groupKey,
      results: found.map(({ result }) => result),
      unreadable,
      parts: found.reduce((sum, { parts }) => sum + parts.length, 0),
    },
    "capture voices: found",
  );
};

export default task;
