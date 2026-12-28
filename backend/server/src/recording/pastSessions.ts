import type { Pool } from "pg";

export type PastSession = {
  id: string;
  projectName: string;
  startedAt: Date;
  endedAt: Date;
};

const NOT_RECORDED = `not exists (
  select 1 from app_public.capture_takes t
   where t.project_id = p.id and t.cancelled_at is null
     and t.started_at < g.ended_at
     and coalesce(t.stopped_at, t.stops_at, 'infinity') > g.started_at
)`;

export const listPastSessions = async (
  pool: Pool,
  organizationId: string,
  limit: number,
): Promise<PastSession[]> => {
  const { rows } = await pool.query<PastSession>(
    `select g.id, p.name as "projectName",
            g.started_at as "startedAt", g.ended_at as "endedAt"
       from app_private.past_session_guesses g
       join app_public.projects p on p.id = g.project_id
      where p.organization_id = $1 and g.started_at is not null
        and g.dismissed_at is null and ${NOT_RECORDED}
      order by g.started_at desc
      limit $2`,
    [organizationId, limit],
  );
  return rows;
};

export type ReviewSession = PastSession & {
  projectId: string;
  projectSlug: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationType: string;
  experimentalFeaturesEnabled: boolean;
  status: "added" | "recorded" | "dismissed" | "suggested";
};

/** Admin review*/
export const listReviewSessions = async (
  pool: Pool,
  { id = null, limit }: { id?: string | null; limit: number },
): Promise<ReviewSession[]> => {
  const { rows } = await pool.query<ReviewSession>(
    `select g.id, p.name as "projectName",
            g.started_at as "startedAt", g.ended_at as "endedAt",
            p.id as "projectId", p.slug as "projectSlug",
            o.id as "organizationId", o.name as "organizationName",
            o.slug as "organizationSlug",
            upper(o.organization_type::text) as "organizationType",
            o.experimental_features_enabled as "experimentalFeaturesEnabled",
            case
              when exists (
                select 1 from app_public.capture_takes t
                 where t.project_id = p.id and t.cancelled_at is null
                   and t.started_at = g.started_at
                   and t.stopped_at = g.ended_at) then 'added'
              when not ${NOT_RECORDED} then 'recorded'
              when g.dismissed_at is not null then 'dismissed'
              else 'suggested'
            end as status
       from app_private.past_session_guesses g
       join app_public.projects p on p.id = g.project_id
       join app_public.organizations o on o.id = p.organization_id
      where g.started_at is not null and not o.is_practice
        and ($1::uuid is null or g.id = $1)
      order by g.started_at desc
      limit $2`,
    [id, limit],
  );
  return rows;
};

export const keepPastSessions = async (
  pool: Pool,
  organizationId: string,
  userId: string,
  ids: string[],
): Promise<number> => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Locked like Record does, so pressing twice can't make two. In order, so
    // two people adding at once can't deadlock
    await client.query(
      `select 1 from app_public.projects
        where organization_id = $2
          and id in (select project_id from app_private.past_session_guesses
                      where id = any($1::uuid[]))
        order by id for update`,
      [ids, organizationId],
    );
    const { rowCount } = await client.query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_by, started_at,
          stopped_by, stopped_at)
       select p.organization_id, p.id, $3, g.started_at, $3, g.ended_at
         from app_private.past_session_guesses g
         join app_public.projects p on p.id = g.project_id
        where g.id = any($1::uuid[]) and p.organization_id = $2
          and g.started_at is not null
          and ${NOT_RECORDED}`,
      [ids, organizationId, userId],
    );
    await client.query("commit");
    return rowCount ?? 0;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
};

export const dismissPastSessions = async (
  pool: Pool,
  organizationId: string,
  ids: string[],
): Promise<void> => {
  await pool.query(
    `update app_private.past_session_guesses g
        set dismissed_at = now()
       from app_public.projects p
      where p.id = g.project_id and p.organization_id = $2
        and g.id = any($1::uuid[]) and g.dismissed_at is null`,
    [ids, organizationId],
  );
};
