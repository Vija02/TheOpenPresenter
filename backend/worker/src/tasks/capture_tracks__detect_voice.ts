import { media } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

import { analyseTrack } from "../transcription/analyse";
import { withLocalCopy } from "../transcription/audio";
import { saveLevels } from "../transcription/levels";
import { queueCompareMics } from "../transcription/queue";
import type { TrackAudio } from "../transcription/trackAudio";

/** One mic per job, so other work can go in between */
const task: Task = async (inPayload, { withPgClient, job }) => {
  const { trackId, groupKey } = inPayload as {
    trackId: string;
    groupKey: string;
  };
  const { rows } = await withPgClient((client) =>
    client.query<{ media_name: string; pieces_included: number }>(
      `select v.pieces_included,
              coalesce(opus.media_name, original.media_name) as media_name
         from app_public.capture_track_versions v
         join app_public.medias original on original.id = v.media_id
         left join app_public.medias opus on opus.id = v.opus_media_id
        where v.track_id = $1
        order by v.is_complete desc, v.created_at desc limit 1`,
      [trackId],
    ),
  );
  const version = rows[0];
  if (version) {
    const { store } = new media[
      process.env.STORAGE_TYPE as "file" | "s3"
    ].mediaHandler(withPgClient);
    let audio: TrackAudio | null = null;
    try {
      audio = await withLocalCopy(store, version.media_name, analyseTrack);
    } catch (err) {
      if (job.attempts < job.max_attempts) throw err;
      // eg. a mic that recorded nothing: the others still count
      logger.warn({ err, trackId }, "capture voices: track can't be read");
    }
    await withPgClient((client) =>
      saveLevels(client, trackId, version.pieces_included, audio),
    );
  }
  await withPgClient((client) => queueCompareMics(client, groupKey));
};

export default task;
