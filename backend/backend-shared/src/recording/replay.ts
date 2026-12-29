import type { Pool } from "pg";
import * as Y from "yjs";

import { RECORDING_AUTHOR_SQL } from "../cloud/sync/recordings/protocol";

type Queryable = Pick<Pool, "query">;

export type ReplayUpdate = {
  at: Date;
  author: string | null;
  /** `checkpoint`: a load inside the window, holding changes made while closed */
  source: "connection" | "server" | "checkpoint";
  update: Buffer;
};

export type ReplayWindow = {
  /** The document at `from` */
  checkpoint: { at: Date; state: Buffer } | null;
  /** In order, after `from` */
  updates: ReplayUpdate[];
  /** More updates than the limit: the window ends early, at the last one */
  truncated: boolean;
};

const MAX_UPDATES = 20_000;

const AUTHOR = RECORDING_AUTHOR_SQL;

/** A recording someone started (or the schedule did), with what changed in it */
export type OrganizationSession = {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  projectDeleted: boolean;
  startedAt: Date;
  /** Now, while it's still recording */
  endedAt: Date;
  inProgress: boolean;
  changes: number;
  authors: string[];
};

export const listOrganizationSessions = async (
  pool: Queryable,
  organizationId: string,
  limit: number,
): Promise<OrganizationSession[]> => {
  const { rows } = await pool.query<{
    id: string;
    project_id: string;
    project_name: string;
    project_slug: string;
    project_deleted: boolean;
    started_at: Date;
    ended_at: Date;
    in_progress: boolean;
    changes: number;
    authors: string[];
  }>(
    `select t.id, t.project_id, p.name as project_name, p.slug as project_slug,
            p.deleted_at is not null as project_deleted, t.started_at, e.ended_at, e.ended_at >= now() as in_progress,
            stats.changes, stats.authors
       from app_public.capture_takes t
       join app_public.projects p on p.id = t.project_id
       -- Until Stop, or its planned end; now while it's still going
       cross join lateral (
         select least(coalesce(t.stopped_at, t.stops_at, now()), now()) as ended_at
       ) e
       cross join lateral (
         select count(*)::int as changes,
                coalesce(array_agg(distinct ${AUTHOR})
                  filter (where ${AUTHOR} is not null), '{}') as authors
           from app_private.project_document_updates d
           left join app_public.users u on u.id = d.author_user_id
           left join app_public.screens s on s.id = d.author_screen_id
          where d.project_id = t.project_id
            and d.created_at >= t.started_at
            and d.created_at <= e.ended_at
       ) stats
      where t.organization_id = $1
        -- Planned ones that haven't started, or were removed, aren't recordings
        and t.started_at <= now() and t.cancelled_at is null
      order by t.started_at desc
      limit $2`,
    [organizationId, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    projectName: r.project_name,
    projectSlug: r.project_slug,
    projectDeleted: r.project_deleted,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    inProgress: r.in_progress,
    changes: r.changes,
    authors: r.authors,
  }));
};

type UpdateRow = {
  created_at: Date;
  author: string | null;
  source: "connection" | "server";
  origin: "local" | "synced";
  update: Buffer;
};

const toReplayUpdate = (r: UpdateRow): ReplayUpdate => ({
  at: r.created_at,
  author: r.author,
  source: r.source,
  update: r.update,
});

/** Synced rows are all included: the checkpoint may not hold them, and Yjs ignores repeats */
export const updatesBetween = async (
  pool: Queryable,
  projectId: string,
  uptoUpdateId: string | null,
  after: Date | null,
  upTo: Date,
  limit: number | null,
) =>
  (
    await pool.query<UpdateRow>(
      `select d.created_at, d.source, d.origin, d.update,
              ${AUTHOR} as author
         from app_private.project_document_updates d
         left join app_public.users u on u.id = d.author_user_id
         left join app_public.screens s on s.id = d.author_screen_id
        where d.project_id = $1
          and d.created_at <= $2
          and ($3::timestamptz is null or d.created_at > $3)
          and (d.origin = 'synced' or d.id > coalesce($4::bigint, 0))
        order by d.created_at, d.id
        limit $5`,
      [projectId, upTo, after, uptoUpdateId, limit],
    )
  ).rows;

export const checkpointAtOrBefore = async (
  pool: Queryable,
  projectId: string,
  at: Date,
  { localOnly = false } = {},
) =>
  (
    await pool.query<{
      created_at: Date;
      state: Buffer;
      state_hash: string;
      reason: string;
      upto_update_id: string | null;
      origin: string;
    }>(
      `select created_at, state, state_hash, reason, upto_update_id::text,
              origin
         from app_private.project_document_checkpoints
        where project_id = $1 and created_at <= $2
          and (origin = 'local' or not $3)
        order by created_at desc, id desc
        limit 1`,
      [projectId, at, localOnly],
    )
  ).rows[0];

export const loadReplayWindow = async (
  pool: Queryable,
  projectId: string,
  from: Date,
  to: Date,
): Promise<ReplayWindow> => {
  const justBefore = new Date(+from - 1);
  let checkpoint = await checkpointAtOrBefore(pool, projectId, justBefore);

  let reopened: { state: Buffer } | null = null;
  // Only a reopen here, shown in the first session after it
  const opensThisSession =
    checkpoint?.reason === "load" &&
    checkpoint.origin === "local" &&
    (
      await pool.query(
        `select 1 from app_private.project_document_updates
          where project_id = $1 and created_at > $2 and created_at < $3
          limit 1`,
        [projectId, checkpoint.created_at, from],
      )
    ).rowCount === 0;
  if (checkpoint && opensThisSession) {
    const previous = await checkpointAtOrBefore(
      pool,
      projectId,
      new Date(+checkpoint.created_at - 1),
      { localOnly: true },
    );
    if (previous && previous.state_hash !== checkpoint.state_hash) {
      reopened = checkpoint;
      checkpoint = previous;
    }
  }
  const upto = checkpoint?.upto_update_id ?? null;

  const before = await updatesBetween(
    pool,
    projectId,
    upto,
    null,
    justBefore,
    null,
  );
  const during = await updatesBetween(
    pool,
    projectId,
    upto,
    justBefore,
    to,
    MAX_UPDATES + 1,
  );
  const truncated = during.length > MAX_UPDATES;
  const played = during.slice(0, MAX_UPDATES).map(toReplayUpdate);
  const end = truncated ? played[played.length - 1]!.at : to;

  // Reopening writes a load checkpoint: the only record of changes made while closed
  const { rows: loads } = await pool.query<{ created_at: Date; state: Buffer }>(
    `select created_at, state
       from app_private.project_document_checkpoints
      where project_id = $1 and reason = 'load' and origin = 'local'
        and created_at > $2 and created_at <= $3
      order by created_at, id`,
    [projectId, justBefore, end],
  );

  const updates = [
    ...(reopened
      ? [
          {
            at: from,
            author: null,
            source: "checkpoint" as const,
            update: reopened.state,
          },
        ]
      : []),
    ...played,
    ...loads.map(
      (l): ReplayUpdate => ({
        at: l.created_at,
        author: null,
        source: "checkpoint",
        update: l.state,
      }),
    ),
  ].sort((a, b) => +a.at - +b.at);

  // Rebuilt here, so the page gets one state rather than all the history before
  let start: Buffer | null = checkpoint?.state ?? null;
  if (before.length > 0) {
    const doc = new Y.Doc();
    if (checkpoint) Y.applyUpdate(doc, checkpoint.state);
    for (const row of before) Y.applyUpdate(doc, row.update);
    start = Buffer.from(Y.encodeStateAsUpdate(doc));
    doc.destroy();
  }

  return {
    checkpoint: start ? { at: from, state: start } : null,
    updates,
    truncated,
  };
};

export const rebuildDocumentAt = async (
  pool: Queryable,
  projectId: string,
  at: Date,
): Promise<Y.Doc> => {
  const checkpoint = await checkpointAtOrBefore(pool, projectId, at);
  const rows = await updatesBetween(
    pool,
    projectId,
    checkpoint?.upto_update_id ?? null,
    null,
    at,
    null,
  );
  const doc = new Y.Doc();
  if (checkpoint) Y.applyUpdate(doc, checkpoint.state);
  for (const { update } of rows) Y.applyUpdate(doc, update);
  return doc;
};
