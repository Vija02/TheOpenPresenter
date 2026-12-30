import { media } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";
import * as Y from "yjs";

/**
 * Links every project's files from what its document uses, for files added
 * before the server linked them on save (library picks, old imports, sync).
 * Deleted projects too, as their recordings still show them.
 */
const TASK_NAME = "projects__link_document_media";
const BATCH = 500;

const task: Task = async (_payload, { withPgClient }) => {
  let lastId = "00000000-0000-0000-0000-000000000000";
  let projects = 0;
  let linked = 0;

  let ids: { id: string }[];
  do {
    ({ rows: ids } = await withPgClient((pgClient) =>
      pgClient.query<{ id: string }>(
        `select id from app_public.projects
          where document is not null and id > $1
          order by id limit $2`,
        [lastId, BATCH],
      ),
    ));

    for (const { id } of ids) {
      lastId = id;
      try {
        // Documents can be megabytes, so one at a time
        const {
          rows: [project],
        } = await withPgClient((pgClient) =>
          pgClient.query<{ document: Buffer | null }>(
            `select document from app_public.projects where id = $1`,
            [id],
          ),
        );
        if (!project?.document) continue;
        const doc = new Y.Doc();
        Y.applyUpdate(doc, project.document);
        linked += await media.linkDocumentMedia(withPgClient, id, doc);
        doc.destroy();
        projects++;
      } catch (err) {
        logger.error({ err, projectId: id }, `${TASK_NAME}: project failed`);
      }
    }
  } while (ids.length === BATCH);

  logger.info({ projects, linked }, `${TASK_NAME}: done`);
};

module.exports = task;
