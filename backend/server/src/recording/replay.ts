import type { Pool } from "pg";
import * as Y from "yjs";

/** Synced rows are all applied: the checkpoint may not include them, and Yjs ignores repeats */
export const rebuildDocumentAt = async (
  pool: Pool,
  projectId: string,
  at: Date,
): Promise<Y.Doc> => {
  const doc = new Y.Doc();

  const {
    rows: [checkpoint],
  } = await pool.query<{ state: Buffer; upto_update_id: string | null }>(
    `select state, upto_update_id::text
       from app_private.project_document_checkpoints
      where project_id = $1 and created_at <= $2
      order by created_at desc, id desc
      limit 1`,
    [projectId, at],
  );
  if (checkpoint) Y.applyUpdate(doc, checkpoint.state);

  const { rows } = await pool.query<{ update: Buffer }>(
    `select update
       from app_private.project_document_updates
      where project_id = $1
        and created_at <= $2
        and (origin = 'synced' or id > coalesce($3::bigint, 0))
      order by created_at, id`,
    [projectId, at, checkpoint?.upto_update_id ?? null],
  );
  for (const row of rows) Y.applyUpdate(doc, row.update);

  return doc;
};
