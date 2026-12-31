import { logger } from "@repo/observability";
import { Task } from "graphile-worker";

/**
 * Claims the files that recordings made before claims existed show, so
 * deleting them hides them instead. New recordings claim as they're written.
 */
const TASK_NAME = "recordings__claim_media";

const CLAIM = (table: string, column: string, where: string) => `
  insert into app_private.recording_medias (project_id, media_id)
  select distinct p.id, m.id
  from app_private.${table} r
  join app_public.projects p on p.id = r.project_id
  cross join lateral app_private.recorded_media_ids(r.${column}) as f(media_id)
  join app_public.medias m
    on m.id = f.media_id and m.organization_id = p.organization_id
  where ${where}
  on conflict do nothing`;

const task: Task = async (_payload, { withPgClient }) => {
  const { rows: projects } = await withPgClient((pgClient) =>
    pgClient.query<{ id: string }>(
      `select distinct project_id as id from app_private.project_document_updates
       union
       select distinct project_id from app_private.project_document_checkpoints`,
    ),
  );

  let claimed = 0;
  for (const { id } of projects) {
    try {
      const updates = await withPgClient((pgClient) =>
        pgClient.query(
          CLAIM("project_document_updates", "update", "r.project_id = $1"),
          [id],
        ),
      );
      claimed += updates.rowCount ?? 0;

      // Each can be megabytes, so one at a time
      const { rows: checkpoints } = await withPgClient((pgClient) =>
        pgClient.query<{ id: string }>(
          `select id from app_private.project_document_checkpoints
            where project_id = $1`,
          [id],
        ),
      );
      for (const checkpoint of checkpoints) {
        const result = await withPgClient((pgClient) =>
          pgClient.query(
            CLAIM("project_document_checkpoints", "state", "r.id = $1"),
            [checkpoint.id],
          ),
        );
        claimed += result.rowCount ?? 0;
      }
    } catch (err) {
      logger.error({ err, projectId: id }, `${TASK_NAME}: project failed`);
    }
  }

  logger.info({ projects: projects.length, claimed }, `${TASK_NAME}: done`);
};

module.exports = task;
