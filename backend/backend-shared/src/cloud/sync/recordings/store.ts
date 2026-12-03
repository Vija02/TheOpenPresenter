import {
  RECORDING_AUTHOR_SQL,
  RECORDING_PAGE_BYTES,
  RECORDING_PAGE_CHECKPOINTS,
  RECORDING_PAGE_UPDATES,
  type RecordingCursor,
  type RecordingHeads,
  type RecordingPage,
  type SyncedCheckpoint,
  type SyncedUpdate,
} from "./protocol";

type Queryable = {
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
};

// octet_length reads sizes without loading the content
const nextPageIds = async (
  pool: Queryable,
  table: "updates" | "checkpoints",
  projectId: string,
  after: string,
  localOnly: boolean,
) => {
  const column = table === "updates" ? "update" : "state";
  const limit =
    table === "updates" ? RECORDING_PAGE_UPDATES : RECORDING_PAGE_CHECKPOINTS;
  const { rows } = await pool.query(
    `select id::text, octet_length(${column}) as bytes
       from app_private.project_document_${table}
      where project_id = $1 and id > $2 ${localOnly ? "and origin = 'local'" : ""}
      order by id
      limit $3`,
    [projectId, after, limit + 1],
  );
  const ids: string[] = [];
  let bytes = 0;
  for (const row of rows.slice(0, limit)) {
    // At least one row, however big
    if (ids.length > 0 && bytes + row.bytes > RECORDING_PAGE_BYTES) break;
    ids.push(row.id);
    bytes += row.bytes;
  }
  return {
    ids,
    last: ids[ids.length - 1] ?? after,
    more: rows.length > ids.length,
  };
};

/**
 * Without `forStudio`: this server's own rows, to push. With it: what the
 * cloud serves that studio, minus its own pushes, which the cursor still
 * moves past.
 */
export const recordingsAfter = async (
  pool: Queryable,
  projectId: string,
  after: RecordingCursor,
  forStudio?: string | null,
): Promise<RecordingPage> => {
  const localOnly = forStudio === undefined;
  const updatePage = await nextPageIds(
    pool,
    "updates",
    projectId,
    after.update,
    localOnly,
  );
  const checkpointPage = await nextPageIds(
    pool,
    "checkpoints",
    projectId,
    after.checkpoint,
    localOnly,
  );
  const leftOut = localOnly
    ? ""
    : "and ($3::uuid is null or synced_from is distinct from $3::uuid)";
  const params = (ids: string[]) =>
    localOnly ? [projectId, ids] : [projectId, ids, forStudio];

  const { rows: updates } = await pool.query(
    `select d.uid, d.created_at, d.source, d.author_kind,
            d.author_cloud_user_id, d.update, ${RECORDING_AUTHOR_SQL} as author
       from app_private.project_document_updates d
       left join app_public.users u on u.id = d.author_user_id
       left join app_public.screens s on s.id = d.author_screen_id
      where d.project_id = $1 and d.id = any($2::bigint[]) ${leftOut}
      order by d.id`,
    params(updatePage.ids),
  );
  const { rows: checkpoints } = await pool.query(
    `select uid, created_at, reason, state_hash, state
       from app_private.project_document_checkpoints
      where project_id = $1 and id = any($2::bigint[]) ${leftOut}
      order by id`,
    params(checkpointPage.ids),
  );

  return {
    now: new Date().toISOString(),
    cursor: { update: updatePage.last, checkpoint: checkpointPage.last },
    updates: updates.map((r) => ({
      uid: r.uid,
      at: r.created_at.toISOString(),
      source: r.source,
      authorName: r.author,
      authorKind: r.author_kind,
      authorCloudUserId: r.author_cloud_user_id,
      update: r.update.toString("base64"),
    })),
    checkpoints: checkpoints.map((r) => ({
      uid: r.uid,
      at: r.created_at.toISOString(),
      reason: r.reason,
      stateHash: r.state_hash,
      state: r.state.toString("base64"),
    })),
    more: updatePage.more || checkpointPage.more,
  };
};

export const recordingHeads = async (
  pool: Queryable,
  projectIds: string[],
): Promise<RecordingHeads> => {
  const { rows } = await pool.query(
    `select p.id,
            coalesce((select max(id) from app_private.project_document_updates
                       where project_id = p.id), 0)::text as update,
            coalesce((select max(id) from app_private.project_document_checkpoints
                       where project_id = p.id), 0)::text as checkpoint
       from unnest($1::uuid[]) as p(id)`,
    [projectIds],
  );
  return Object.fromEntries(
    rows.map((r) => [r.id, { update: r.update, checkpoint: r.checkpoint }]),
  );
};

/** Changes made as the pushing studio's account link to it, not a name */
export const storeSyncedRecordings = async (
  pool: Queryable,
  projectId: string,
  updates: SyncedUpdate[],
  checkpoints: SyncedCheckpoint[],
  from: { studio: string; userId: string } | null,
) => {
  if (updates.length > 0) {
    await pool.query(
      `insert into app_private.project_document_updates
         (project_id, uid, created_at, origin, source, author_user_id,
          author_name, author_kind, update, synced_from)
       select $1, u.uid, u.created_at, 'synced', u.source, usr.id,
              case when usr.id is null then u.author_name end,
              coalesce(u.author_kind, case when usr.id is not null then 'user' end),
              u.update, $10::uuid
         from unnest($2::uuid[], $3::timestamptz[], $4::text[], $5::text[],
                     $6::text[], $7::uuid[], $8::bytea[])
           as u(uid, created_at, source, author_name, author_kind,
                cloud_user_id, update)
         left join app_public.users usr
           on usr.id = u.cloud_user_id and usr.id = $9::uuid
       on conflict (project_id, uid) do nothing`,
      [
        projectId,
        updates.map((u) => u.uid),
        updates.map((u) => u.at),
        updates.map((u) => u.source),
        updates.map((u) => u.authorName),
        updates.map((u) => u.authorKind),
        updates.map((u) => u.authorCloudUserId),
        updates.map((u) => Buffer.from(u.update, "base64")),
        from?.userId ?? null,
        from?.studio ?? null,
      ],
    );
  }
  for (const c of checkpoints) {
    await pool.query(
      `insert into app_private.project_document_checkpoints
         (project_id, uid, created_at, origin, reason, state_hash, state,
          synced_from)
       values ($1, $2, $3, 'synced', $4, $5, $6, $7)
       on conflict (project_id, uid) do nothing`,
      [
        projectId,
        c.uid,
        c.at,
        c.reason,
        c.stateHash,
        Buffer.from(c.state, "base64"),
        from?.studio ?? null,
      ],
    );
  }
};
