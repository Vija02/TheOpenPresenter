import { capture } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

/**
 * A camera that went quiet (flat battery, closed page) may never finish.
 * Joins what's here so it can be watched; a complete video replaces it later.
 */
const task: Task = async (_payload, { withPgClient }) => {
  const queued = await withPgClient(async (client) => {
    // A worker killed on the last attempt never marks it failed
    await client.query(
      `update app_private.capture_track_uploads u
          set join_status = 'failed', join_failed_at = now()
        where u.join_status in ('queued', 'running')
          and not exists (
            select 1 from graphile_worker.jobs j
             where j.key = 'capture_join:' || u.track_id
               and (j.attempts < j.max_attempts or j.locked_at is not null)
          )`,
    );

    const { rows } = await client.query<{ id: string }>(
      `select t.id
         from app_public.capture_tracks t
         join app_private.capture_track_uploads u on u.track_id = t.id
        where u.contiguous_pieces > 0
          and (t.piece_count is null or u.contiguous_pieces < t.piece_count)
          and u.last_seen_at < now() - interval '3 minutes'
          -- Failed ones are retried below, with backoff
          and u.join_status not in ('queued', 'running', 'failed')
          and u.pieces_deleted_at is null
          and u.contiguous_pieces > coalesce((
            select max(v.pieces_included) from app_public.capture_track_versions v
             where v.track_id = t.id
          ), 0)`,
    );
    for (const { id } of rows) await capture.queueCaptureJoin(client, id);

    // eg. storage was down: retry after 1, 2, 4, 8 and 16 hours
    const { rows: failed } = await client.query<{ id: string }>(
      `update app_private.capture_track_uploads u
          set join_retries = u.join_retries + 1
        where u.join_status = 'failed'
          and u.pieces_deleted_at is null
          and u.join_retries < ${MAX_RETRIES}
          and u.join_failed_at < now() - interval '1 hour' * power(2, u.join_retries)
        returning u.track_id as id`,
    );
    for (const { id } of failed) await capture.queueCaptureJoin(client, id);
    return rows.length + failed.length;
  });
  if (queued > 0)
    logger.info({ queued }, "capture sweep: joining quiet tracks");

  await closeAbandoned(withPgClient);
};

const MAX_RETRIES = 5;

/** After a week quiet, what's saved is final: free its pieces */
const closeAbandoned = async (
  withPgClient: Parameters<Task>[1]["withPgClient"],
) => {
  const ids = await withPgClient(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `select t.id
         from app_public.capture_tracks t
         join app_private.capture_track_uploads u on u.track_id = t.id
        where u.pieces_deleted_at is null
          and u.last_seen_at < now() - interval '7 days'
          and u.join_status not in ('queued', 'running')
          and (t.piece_count is null or u.contiguous_pieces < t.piece_count)
          and u.contiguous_pieces <= coalesce((
            select max(v.pieces_included) from app_public.capture_track_versions v
             where v.track_id = t.id
          ), 0)
        limit 50`,
    );
    return rows.map((r) => r.id);
  });
  const store = capture.getCapturePieceStore();
  for (const id of ids) {
    try {
      // Marked first: a piece arriving meanwhile is refused, not lost later
      await withPgClient((client) =>
        client.query(
          `update app_private.capture_track_uploads
              set pieces_deleted_at = now() where track_id = $1`,
          [id],
        ),
      );
      await store.deleteTrack(id);
      await withPgClient((client) =>
        client.query(
          `delete from app_private.capture_track_pieces where track_id = $1`,
          [id],
        ),
      );
    } catch (err) {
      logger.warn({ err, trackId: id }, "capture sweep: couldn't close track");
    }
  }
  if (ids.length > 0) {
    logger.info({ closed: ids.length }, "capture sweep: closed quiet tracks");
  }
};

module.exports = task;
