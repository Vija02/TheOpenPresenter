/** A track still being recorded is joined again and again: wait for it to settle */
export const OPUS_SETTLE_MS = 10 * 60_000;

export const queueOpus = (
  client: { query: (text: string, values: unknown[]) => Promise<unknown> },
  trackId: string,
  delayMs: number,
) =>
  client.query(
    `select graphile_worker.add_job(
       'capture_tracks__opus', json_build_object('trackId', $1::text),
       queue_name := 'capture_opus:' || $1::text,
       priority := 10,
       run_at := now() + $2 * interval '1 millisecond',
       job_key := 'capture_opus:' || $1::text, job_key_mode := 'replace',
       max_attempts := 3
     )`,
    [trackId, delayMs],
  );
