import type { Pool } from "pg";
import * as Y from "yjs";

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

export type RecordingSession = {
  startedAt: Date;
  endedAt: Date;
  changes: number;
};

/** Changes further apart than this start a new session */
const SESSION_GAP = "30 minutes";
const MAX_UPDATES = 20_000;

/** Who to show for a change; null shows as automatic. Needs `d`, `u` and `s` */
const AUTHOR = `case
  when d.author_name is not null then d.author_name
  when u.id is not null then coalesce(nullif(u.name, ''), u.username)
  when s.id is not null then s.name
  when d.author_kind = 'user' then '(Deleted user)'
  when d.author_kind = 'screen' then '(Deleted screen)'
end`;
/** Sessions are listed for the most recently used projects only */
const RECENT_PROJECTS = 50;

export type OrganizationSession = RecordingSession & {
  projectId: string;
  projectName: string;
  projectSlug: string;
  authors: string[];
};

export const listOrganizationSessions = async (
  pool: Pool,
  organizationId: string,
  limit: number,
): Promise<OrganizationSession[]> => {
  const { rows } = await pool.query<{
    project_id: string;
    project_name: string;
    project_slug: string;
    started_at: Date;
    ended_at: Date;
    changes: number;
    authors: string[];
  }>(
    `with recent as (
       -- One index lookup per project, rather than every row of the organization
       select p.id
         from app_public.projects p
        where p.organization_id = $1
        order by (select max(created_at)
                    from app_private.project_document_updates d
                   where d.project_id = p.id) desc nulls last
        limit $4
     ), gaps as (
       select d.id, d.project_id, d.created_at,
              ${AUTHOR} as author,
              d.created_at - lag(d.created_at)
                over (partition by d.project_id order by d.created_at, d.id)
                as gap
         from app_private.project_document_updates d
         left join app_public.users u on u.id = d.author_user_id
         left join app_public.screens s on s.id = d.author_screen_id
        where d.project_id in (select id from recent)
     ), numbered as (
       select project_id, created_at, author,
              count(*) filter (where gap is null or gap > $2::interval)
                over (partition by project_id order by created_at, id
                      rows unbounded preceding) as session
         from gaps
     )
     select n.project_id, p.name as project_name, p.slug as project_slug,
            min(n.created_at) as started_at, max(n.created_at) as ended_at,
            count(*)::int as changes,
            coalesce(array_agg(distinct n.author)
              filter (where n.author is not null), '{}') as authors
       from numbered n
       join app_public.projects p on p.id = n.project_id
      group by n.project_id, p.name, p.slug, n.session
      order by started_at desc
      limit $3`,
    [organizationId, SESSION_GAP, limit, RECENT_PROJECTS],
  );
  return rows.map((r) => ({
    projectId: r.project_id,
    projectName: r.project_name,
    projectSlug: r.project_slug,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    changes: r.changes,
    authors: r.authors,
  }));
};

type UpdateRow = {
  created_at: Date;
  author: string | null;
  source: "connection" | "server";
  update: Buffer;
};

const toReplayUpdate = (r: UpdateRow): ReplayUpdate => ({
  at: r.created_at,
  author: r.author,
  source: r.source,
  update: r.update,
});

/** Synced rows are all included: the checkpoint may not hold them, and Yjs ignores repeats */
const updatesBetween = async (
  pool: Pool,
  projectId: string,
  uptoUpdateId: string | null,
  after: Date | null,
  upTo: Date,
  limit: number | null,
) =>
  (
    await pool.query<UpdateRow>(
      `select d.created_at, d.source, d.update,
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

const checkpointAtOrBefore = async (pool: Pool, projectId: string, at: Date) =>
  (
    await pool.query<{
      created_at: Date;
      state: Buffer;
      state_hash: string;
      reason: string;
      upto_update_id: string | null;
    }>(
      `select created_at, state, state_hash, reason, upto_update_id::text
         from app_private.project_document_checkpoints
        where project_id = $1 and created_at <= $2
        order by created_at desc, id desc
        limit 1`,
      [projectId, at],
    )
  ).rows[0];

export const loadReplayWindow = async (
  pool: Pool,
  projectId: string,
  from: Date,
  to: Date,
): Promise<ReplayWindow> => {
  const justBefore = new Date(+from - 1);
  let checkpoint = await checkpointAtOrBefore(pool, projectId, justBefore);

  let reopened: { state: Buffer } | null = null;
  // Only when this session is the first since: otherwise an earlier one showed it
  const opensThisSession =
    checkpoint?.reason === "load" &&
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
      where project_id = $1 and reason = 'load'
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
  pool: Pool,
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
