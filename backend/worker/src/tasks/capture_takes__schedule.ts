import { Task } from "graphile-worker";

/** Someone may press Record and forget it: it stops by itself after this */
const MAX_OPEN_HOURS = 12;

const task: Task = async (_payload, { withPgClient, logger }) => {
  const { rowCount: capped } = await withPgClient((client) =>
    client.query(
      `update app_public.capture_takes t
          set stopped_at = t.started_at + make_interval(hours => $1)
        where t.stops_at is null and t.stopped_at is null
          and t.cancelled_at is null
          and t.started_at < now() - make_interval(hours => $1)`,
      [MAX_OPEN_HOURS],
    ),
  );
  if (capped) {
    logger.info(
      `capture_takes__schedule: stopped ${capped} recordings after ${MAX_OPEN_HOURS} hours`,
    );
  }

  const started = await withPgClient(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `select p.id
         from app_public.projects p,
              app_hidden.auto_capture_window(p) w
        where p.target_date between current_date - 2 and current_date + 2
          and lower(w) <= now()`,
    );

    let count = 0;
    for (const { id } of rows) {
      // Locked like Record does, so pressing it at the same moment can't
      // make a second recording. The insert checks again once locked.
      await client.query("begin");
      try {
        await client.query(
          "select 1 from app_public.projects where id = $1 for update",
          [id],
        );
        const { rowCount } = await client.query(
          `insert into app_public.capture_takes
             (id, organization_id, project_id, started_at, stops_at)
           select app_hidden.auto_capture_take_id(p), p.organization_id, p.id,
                  lower(w), upper(w)
             from app_public.projects p,
                  app_hidden.auto_capture_window(p) w
            where p.id = $1 and lower(w) <= now()
           -- Already made by the cloud, or a studio, and synced here
           on conflict (id) do nothing`,
          [id],
        );
        await client.query("commit");
        count += rowCount ?? 0;
      } catch (err) {
        await client.query("rollback");
        // One project's problem mustn't stop the rest recording
        logger.error(
          `capture_takes__schedule: couldn't start project ${id}: ${err}`,
        );
      }
    }
    return count;
  });
  if (started) {
    logger.info(`capture_takes__schedule: started ${started} recordings`);
  }
};

export default task;
