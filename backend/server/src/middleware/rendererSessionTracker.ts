import { logger } from "@repo/observability";
import { Express } from "express";
import { Pool } from "pg";

import { clientInfoFromUserAgent } from "../utils/clientInfo";
import { isCloudReachable } from "./cloudReachability";
import { getRootPgPool } from "./installDatabasePools";

/** How often an open renderer session bumps `last_seen_at` */
const HEARTBEAT_INTERVAL_MS = 60_000;
const RECONNECT_GRACE_MS = 30_000;

export type RendererSessionParams = {
  client: "renderer" | "remote" | null;
  isPreview: boolean;
  rendererId: string;
  /** Stable per-provider id */
  instanceId: string | null;
  screenId: string | null;
};

type OpenSession = {
  sessionRowId: string;
  timer: NodeJS.Timeout;
  socketId: string;
  projectId: string;
  organizationId: string;
  /** Null once any of it is unknown */
  offlineMs: number | null;
  sampledAt: number;
  pendingClose?: { timer: NodeJS.Timeout; disconnectedAt: Date };
};

/**
 * A single websocket can carry several documents, and the connect/disconnect
 * hooks fire per document, so sessions are keyed by client instance + document
 * rather than by socket alone.
 */
const openSessions = new Map<string, OpenSession>();

/** Count the time since the last sample as online or offline. */
const sampleOffline = (open: OpenSession) => {
  const now = Date.now();
  const elapsed = now - open.sampledAt;
  open.sampledAt = now;

  const reachable = isCloudReachable(open.organizationId, open.projectId);
  if (reachable === null) open.offlineMs = null;
  else if (!reachable && open.offlineMs !== null) open.offlineMs += elapsed;
};

const offlineSeconds = (open: OpenSession) =>
  open.offlineMs === null ? null : Math.round(open.offlineMs / 1000);

const sessionKey = (instanceKey: string, projectId: string) =>
  `${instanceKey}:${projectId}`;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const parseRendererSessionParams = (
  searchParams: URLSearchParams,
): RendererSessionParams => {
  const client = searchParams.get("client");
  const instanceId = searchParams.get("instanceId");
  const screenId = searchParams.get("screenId");

  return {
    client:
      client === "renderer" || client === "remote"
        ? (client as "renderer" | "remote")
        : null,
    isPreview: searchParams.get("preview") === "1",
    rendererId: searchParams.get("rendererId") || "1",
    instanceId:
      instanceId && instanceId !== "undefined" && instanceId !== "null"
        ? instanceId
        : null,
    screenId: screenId && UUID_RE.test(screenId) ? screenId : null,
  };
};

const INSERT_SESSION_SQL = `
  insert into app_private.renderer_sessions
    (organization_id, project_id, screen_id, user_id, renderer_id, is_preview,
     client, app_version, browser, browser_version, os, device_type)
  select
    p.organization_id,
    p.id,
    (select s.id from app_public.screens s
      where s.id = $2::uuid and s.organization_id = p.organization_id),
    (select s.user_id from app_private.sessions s where s.uuid = $3::uuid),
    $4::text,
    $5::boolean,
    $6::text,
    $7::text,
    $8::text,
    $9::text,
    $10::text,
    $11::text
  from app_public.projects p
  where p.id = $1::uuid
  returning id, organization_id
`;

const HEARTBEAT_SQL = `
  update app_private.renderer_sessions
  set last_seen_at = now(),
      offline_seconds = $2::integer
  where id = $1::uuid
    and ended_at is null
`;

const CLOSE_SESSION_SQL = `
  update app_private.renderer_sessions
  set last_seen_at = $2::timestamptz,
      ended_at = $2::timestamptz,
      end_reason = 'disconnect',
      offline_seconds = $3::integer
  where id = $1::uuid
    and ended_at is null
  returning
    organization_id,
    project_id,
    screen_id,
    is_preview,
    extract(epoch from ended_at - started_at)::int as duration_seconds
`;

export const startRendererSession = async ({
  app,
  socketId,
  projectId,
  screenId,
  sessionId,
  userAgent = null,
  params,
}: {
  app: Express;
  socketId: string;
  projectId: string;
  screenId: string | null;
  sessionId: string | null;
  userAgent?: string | null;
  params: RendererSessionParams;
}) => {
  if (params.client !== "renderer") {
    return;
  }

  const key = sessionKey(params.instanceId ?? socketId, projectId);
  const existing = openSessions.get(key);

  if (existing) {
    // A reconnect of a session we already track: resume it instead of opening
    // a second, overlapping row.
    if (existing.pendingClose) {
      clearTimeout(existing.pendingClose.timer);
      existing.pendingClose = undefined;
    }
    existing.socketId = socketId;
    return;
  }

  const rootPgPool = getRootPgPool(app);
  const clientInfo = clientInfoFromUserAgent(userAgent);

  try {
    const {
      rows: [row],
    } = await rootPgPool.query(INSERT_SESSION_SQL, [
      projectId,
      screenId ?? params.screenId,
      sessionId,
      params.rendererId,
      params.isPreview,
      clientInfo?.client ?? null,
      clientInfo?.appVersion ?? null,
      clientInfo?.browser ?? null,
      clientInfo?.browserVersion ?? null,
      clientInfo?.os ?? null,
      clientInfo?.deviceType ?? null,
    ]);

    if (!row) return;

    const timer = setInterval(() => {
      // Until it reconnects, the session ended when the socket dropped
      if (!open.pendingClose) sampleOffline(open);
      rootPgPool
        .query(HEARTBEAT_SQL, [row.id, offlineSeconds(open)])
        .catch((err) => {
          logger.warn({ err }, "Failed to bump renderer session heartbeat");
        });
    }, HEARTBEAT_INTERVAL_MS);
    timer.unref?.();

    const open: OpenSession = {
      sessionRowId: row.id,
      timer,
      socketId,
      projectId,
      organizationId: row.organization_id,
      offlineMs: 0,
      sampledAt: Date.now(),
    };
    openSessions.set(key, open);
  } catch (err) {
    logger.warn({ err, projectId }, "Failed to open renderer session");
  }
};

const closeSession = async ({
  app,
  key,
  open,
  endedAt,
}: {
  app: Express;
  key: string;
  open: OpenSession;
  endedAt: Date;
}) => {
  clearInterval(open.timer);
  openSessions.delete(key);

  const rootPgPool: Pool = getRootPgPool(app);

  try {
    const {
      rows: [row],
    } = await rootPgPool.query(CLOSE_SESSION_SQL, [
      open.sessionRowId,
      endedAt,
      offlineSeconds(open),
    ]);

    if (!row) return;

    logger.info(
      {
        event: "renderer.session.ended",
        rendererSessionId: open.sessionRowId,
        organizationId: row.organization_id,
        projectId: row.project_id,
        screenId: row.screen_id,
        isPreview: row.is_preview,
        durationSeconds: row.duration_seconds,
      },
      "Renderer session ended",
    );
  } catch (err) {
    logger.warn({ err }, "Failed to close renderer session");
  }
};

export const endRendererSession = async ({
  app,
  socketId,
  projectId,
  params,
}: {
  app: Express;
  socketId: string;
  projectId: string;
  params: RendererSessionParams;
}) => {
  const key = sessionKey(params.instanceId ?? socketId, projectId);
  const open = openSessions.get(key);
  if (!open) return;

  // A socket the client already replaced
  if (open.socketId !== socketId) return;

  if (open.pendingClose) return;

  sampleOffline(open);
  const disconnectedAt = new Date();
  const timer = setTimeout(() => {
    const current = openSessions.get(key);
    if (!current || current.sessionRowId !== open.sessionRowId) return;

    void closeSession({ app, key, open: current, endedAt: disconnectedAt });
  }, RECONNECT_GRACE_MS);
  timer.unref?.();

  open.pendingClose = { timer, disconnectedAt };
};
