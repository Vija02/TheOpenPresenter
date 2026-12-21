import type { QueryResult, QueryResultRow } from "pg";

import { WithPgClient } from "../../types";
import { getUrqlClientFromCloudConnection } from "../urqlClientFromCloudConnection";
import { inBatches, queryCloud } from "./cloudQuery";

/** One-way: finished renderer sessions go from the studio to the cloud. */
export type SyncedRendererSession = {
  id: string;
  projectId: string | null;
  rendererId: string;
  isPreview: boolean;
  startedAt: string;
  endedAt: string;
  endReason: string | null;
  offlineSeconds: number | null;
  client?: string | null;
  appVersion?: string | null;
  browser?: string | null;
  browserVersion?: string | null;
  os?: string | null;
  deviceType?: string | null;
};

type Queryable = {
  query<T extends QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
};

// ========================================================================== //
// ================================ Cloud side ============================== //
// ========================================================================== //

/** One sent before its project was here can come again to fill it in. */
export const storePushedRendererSessions = async (
  client: Queryable,
  organizationId: string,
  userId: string | null,
  sessions: SyncedRendererSession[],
): Promise<void> => {
  await client.query(
    `
      insert into app_private.renderer_sessions as rs
        (id, organization_id, project_id, user_id, renderer_id, is_preview,
         started_at, last_seen_at, ended_at, end_reason, offline_seconds,
         source, client, app_version, browser, browser_version, os, device_type)
      select s.id, $1, p.id, $2, s."rendererId", s."isPreview",
        s."startedAt", s."endedAt", s."endedAt", s."endReason",
        s."offlineSeconds", 'studio',
        case when s.client in ('web', 'studio', 'mobile', 'tv', 'screen_app')
          then s.client end,
        left(s."appVersion", 100), left(s.browser, 100),
        left(s."browserVersion", 100), left(s.os, 100),
        left(s."deviceType", 100)
      from jsonb_to_recordset($3::jsonb) as s(
        id uuid, "projectId" uuid, "rendererId" text, "isPreview" boolean,
        "startedAt" timestamptz, "endedAt" timestamptz, "endReason" text,
        "offlineSeconds" integer, client text, "appVersion" text,
        browser text, "browserVersion" text, os text, "deviceType" text
      )
      left join app_public.projects p
        on p.id = s."projectId" and p.organization_id = $1
      on conflict (id) do update set project_id = excluded.project_id
        where rs.organization_id = excluded.organization_id
          and rs.source = 'studio'
          and rs.project_id is null
    `,
    [organizationId, userId, JSON.stringify(sessions)],
  );
};

// ========================================================================== //
// =============================== Studio side ============================== //
// ========================================================================== //

const CLOUD_RENDERER_SESSIONS_PUSH = `
  mutation CloudRendererSessionsPush(
    $organizationSlug: String!
    $sessions: JSON!
  ) {
    cloudRendererSessionsPush(
      organizationSlug: $organizationSlug
      sessions: $sessions
    )
  }
`;

const PUSH_BATCH = 200;

type CloudConnection = {
  id: string;
  host: string;
  session_cookie: string;
  organization_id: string;
  target_organization_slug: string;
};

/**
 * Run after the projects, so the cloud has the ones these belong to. One whose
 * project isn't there yet goes without it, and again once it is.
 */
export const pushRendererSessions = async (
  withPgClient: WithPgClient,
  cloudConnection: CloudConnection,
): Promise<number> => {
  const { rows } = await withPgClient((pgClient) =>
    pgClient.query<{ session: SyncedRendererSession }>(
      `
        select
          jsonb_build_object(
            'id', rs.id,
            'projectId', p.cloud_project_id,
            'rendererId', rs.renderer_id,
            'isPreview', rs.is_preview,
            'startedAt', rs.started_at,
            'endedAt', rs.ended_at,
            'endReason', rs.end_reason,
            'offlineSeconds', rs.offline_seconds,
            'client', rs.client,
            'appVersion', rs.app_version,
            'browser', rs.browser,
            'browserVersion', rs.browser_version,
            'os', rs.os,
            'deviceType', rs.device_type
          ) as session
        from app_private.renderer_sessions rs
        left join app_public.projects p
          on p.id = rs.project_id and p.cloud_connection_id = $2
        where rs.organization_id = $1
          and rs.ended_at is not null
          and (
            rs.synced_at is null
            or (not rs.synced_with_project and p.cloud_project_id is not null)
          )
          and rs.source <> 'studio'
        order by rs.started_at
      `,
      [cloudConnection.organization_id, cloudConnection.id],
    ),
  );

  if (rows.length === 0) return 0;

  const urqlClient = getUrqlClientFromCloudConnection(cloudConnection);
  for (const batch of inBatches(rows, PUSH_BATCH)) {
    const sessions = batch.map((row) => row.session);
    await queryCloud(
      urqlClient,
      CLOUD_RENDERER_SESSIONS_PUSH,
      {
        organizationSlug: cloudConnection.target_organization_slug,
        sessions,
      },
      "mutation",
    );
    await withPgClient((pgClient) =>
      pgClient.query(
        `update app_private.renderer_sessions
         set synced_at = now(), synced_with_project = id = any($2::uuid[])
         where id = any($1::uuid[])`,
        [
          sessions.map((s) => s.id),
          sessions.filter((s) => s.projectId).map((s) => s.id),
        ],
      ),
    );
  }
  return rows.length;
};
