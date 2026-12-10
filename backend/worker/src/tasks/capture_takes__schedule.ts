import { Task } from "graphile-worker";

const task: Task = async (_payload, { withPgClient, logger }) => {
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
             (organization_id, project_id, started_at, stops_at)
           select p.organization_id, p.id, lower(w), upper(w)
             from app_public.projects p,
                  app_hidden.auto_capture_window(p) w
            where p.id = $1 and lower(w) <= now()`,
          [id],
        );
        await client.query("commit");
        count += rowCount ?? 0;
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
    }
    return count;
  });
  if (started) {
    logger.info(`capture_takes__schedule: started ${started} recordings`);
  }
};

export default task;
