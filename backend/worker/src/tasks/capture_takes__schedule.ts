import { Task } from "graphile-worker";

/**
 * Starts recording projects whose category records them, once their time comes
 */
const task: Task = async (_payload, { withPgClient, logger }) => {
  const started = await withPgClient(async (client) => {
    const { rowCount } = await client.query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stops_at)
       select p.organization_id, p.id, lower(w), upper(w)
         from app_public.projects p,
              app_hidden.auto_capture_window(p) w
        -- Projects that can be recording around now
        where p.target_date between current_date - 2 and current_date + 2
          and lower(w) <= now()`,
    );
    return rowCount ?? 0;
  });
  if (started) {
    logger.info(`capture_takes__schedule: started ${started} recordings`);
  }
};

export default task;
