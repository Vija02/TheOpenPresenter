import { PoolClient } from "pg";

export const CAPTURE_JOIN_TASK = "capture_tracks__join";

/** The job key collapses repeat requests while one is still waiting */
export const queueCaptureJoin = async (
  client: Pick<PoolClient, "query">,
  trackId: string,
) => {
  await client.query(
    `update app_private.capture_track_uploads set join_status = 'queued'
      where track_id = $1 and join_status <> 'running'`,
    [trackId],
  );
  await client.query(
    `select graphile_worker.add_job(
       $1, json_build_object('trackId', $2::text),
       job_key := 'capture_join:' || $2::text,
       -- A new job can be added while one runs; the queue keeps them apart
       queue_name := 'capture_join:' || $2::text,
       max_attempts := 5
     )`,
    [CAPTURE_JOIN_TASK, trackId],
  );
};
