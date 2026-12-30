import type { WebSocketLike } from "@hocuspocus/server";
import { media } from "@repo/backend-shared";
import type { YState } from "@repo/base-plugin";
import { DisposableDocumentManager, YjsState } from "@repo/base-plugin/server";
import { PROJECT_DELETED_CHANNEL, PROJECT_DELETED_MESSAGE } from "@repo/lib";
import { logger } from "@repo/observability";
import { Express } from "express";
import { IncomingMessage, ServerResponse } from "http";
import { Pool, PoolClient } from "pg";
import { Middleware } from "postgraphile";
import { Duplex } from "stream";
import type { TLSSocket } from "tls";
import WebSocket, { RawData, WebSocketServer } from "ws";
import * as Y from "yjs";

import {
  getBeforePoolsCloseActions,
  getShutdownActions,
  getUpgradeHandlers,
  getWebsocketMiddlewares,
} from "../app";
import { hocuspocus } from "../hocuspocusInstance";
import {
  forgetOrganizationSync,
  loadOrganizationSync,
} from "../organizationSync";
import { serverPluginApi } from "../pluginManager";
import {
  ProjectRecorder,
  isRecordingEnabled,
} from "../recording/projectRecorder";
import { withPgClientFromPool } from "../utils/withPgClientFromPool";
import { withUserPgPool } from "../utils/withUserPgPool";
import {
  bridgeProjectIfEligible,
  unbridgeProject,
} from "./cloudDocumentBridge";
import { getRootPgPool } from "./installDatabasePools";
import { getMediaHandler } from "./installFileUpload";
import {
  endRendererSession,
  parseRendererSessionParams,
  startRendererSession,
} from "./rendererSessionTracker";

export const disposableDocumentManager: DisposableDocumentManager =
  new DisposableDocumentManager();

/**
 * How long we wait after the last connection closes before deleting a
 * temporary demo project. This gives users a chance to reconnect (page
 * refresh, flaky network, opening the renderer in another tab, etc.)
 * without losing their demo.
 */
const DEMO_PROJECT_DELETE_GRACE_PERIOD_MS = process.env
  .DEMO_PROJECT_DELETE_GRACE_PERIOD_MS
  ? parseInt(process.env.DEMO_PROJECT_DELETE_GRACE_PERIOD_MS, 10)
  : 5 * 60_000;

const pendingDemoProjectDeletions = new Map<string, NodeJS.Timeout>();

const cancelPendingDemoProjectDeletion = (documentName: string) => {
  const timer = pendingDemoProjectDeletions.get(documentName);
  if (timer) {
    clearTimeout(timer);
    pendingDemoProjectDeletions.delete(documentName);
    logger.info(
      { projectId: documentName },
      "Cancelled pending temporary demo project deletion",
    );
  }
};

const HEARTBEAT_THROTTLE_MS = 15_000;
const heartbeatThrottle = new Map<string, number>();
/** Throttles hearbeat. Returns true if can bump */
const throttleHeartbeatCanBump = (key: string): boolean => {
  const now = Date.now();
  const last = heartbeatThrottle.get(key) ?? 0;
  if (now - last < HEARTBEAT_THROTTLE_MS) return false;
  heartbeatThrottle.set(key, now);
  return true;
};

const DELETED_LISTENER_RECONNECT_MS = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const closeDeletedProject = (projectId: string) => {
  const document = hocuspocus.documents.get(projectId);
  if (!document) return;
  document.broadcastStateless(
    JSON.stringify({ type: PROJECT_DELETED_MESSAGE }),
  );
  hocuspocus.closeConnections(projectId);
};

/** For deletes made while nobody listened */
const closeOpenDeletedProjects = async (pool: Pool) => {
  const open = [...hocuspocus.documents.keys()].filter((id) => UUID.test(id));
  if (open.length === 0) return;
  const { rows } = await pool.query<{ id: string }>(
    `select id from app_public.projects
      where id = any($1::uuid[]) and deleted_at is not null
     union all
     select id from unnest($1::uuid[]) as u(id)
      where not exists (select 1 from app_public.projects p where p.id = u.id)`,
    [open],
  );
  for (const { id } of rows) closeDeletedProject(id);
};

export const listenForDeletedProjects = async (app: Express) => {
  const rootPgPool = getRootPgPool(app);
  let listener: PoolClient | null = null;
  let stopped = false;

  const connect = async (reconnecting: boolean) => {
    const client = await rootPgPool.connect();
    listener = client;
    client.on("notification", (msg) => {
      if (msg.channel === PROJECT_DELETED_CHANNEL && msg.payload) {
        closeDeletedProject(msg.payload);
      }
    });
    client.on("error", (err) => {
      logger.error({ err }, "Deleted project listener error; reconnecting");
      client.release(err);
      if (listener === client) listener = null;
      scheduleReconnect();
    });
    await client.query(`LISTEN "${PROJECT_DELETED_CHANNEL}"`);
    if (reconnecting) await closeOpenDeletedProjects(rootPgPool);
  };

  const scheduleReconnect = () => {
    if (stopped) return;
    setTimeout(() => {
      connect(true).catch((err) => {
        logger.error({ err }, "Failed to reconnect deleted project listener");
        scheduleReconnect();
      });
    }, DELETED_LISTENER_RECONNECT_MS);
  };

  try {
    await connect(false);
  } catch (err) {
    logger.error({ err }, "Failed to start deleted project listener");
    scheduleReconnect();
  }

  getShutdownActions(app).push(() => {
    stopped = true;
    listener?.release();
    listener = null;
  });
};

const linkDocumentMedia = async (
  app: Express,
  projectId: string,
  document: Y.Doc,
) => {
  await media.linkDocumentMedia(
    withPgClientFromPool(getRootPgPool(app)),
    projectId,
    document,
  );
};

export const unlinkDeletedPlugin = async (
  app: Express,
  projectId: string,
  document: Y.Doc,
  pluginId: string,
) => {
  try {
    await linkDocumentMedia(app, projectId, document);
    await getMediaHandler(app).unlinkPlugin(pluginId, { projectId });
  } catch (err) {
    logger.error(
      { err, projectId, pluginId },
      "Failed to unlink a deleted plugin's media",
    );
  }
};

export default async function installHocuspocus(app: Express) {
  const recorder = isRecordingEnabled()
    ? new ProjectRecorder(getRootPgPool(app))
    : null;
  if (recorder) {
    getBeforePoolsCloseActions(app).push(() => recorder.flushAll());
  }
  await listenForDeletedProjects(app);

  hocuspocus.configure({
    name: "Hocuspocus Server",
    onStoreDocument: async (data) => {
      const rootPgPool = getRootPgPool(app);
      const { rowCount } = await rootPgPool.query(
        "update app_public.projects set document = $1 where id = $2 and deleted_at is null",
        [Buffer.from(Y.encodeStateAsUpdate(data.document)), data.documentName],
      );
      if (!rowCount) return;

      try {
        await linkDocumentMedia(app, data.documentName, data.document);
      } catch (err) {
        logger.error(
          { err, projectId: data.documentName },
          "Failed to link the document's media",
        );
      }
    },
    onAuthenticate: async (data) => {
      const sessionId: string | null = data.context.session_id ?? null;
      const screenGuestSessionId: string | null =
        data.context.screen_guest_session_id ?? null;

      await withUserPgPool(
        app,
        sessionId,
        async (client) => {
          const {
            rows: [row],
          } = await client.query(
            // If they have access to the row, they have access to this project
            "select 1 from app_public.projects where id = $1",
            [data.documentName],
          );
          if (!row) {
            throw new Error("Not Authorized");
          }
        },
        screenGuestSessionId,
      );
    },
    onLoadDocument: async (data) => {
      // The document is being used again, so keep it around.
      cancelPendingDemoProjectDeletion(data.documentName);

      const rootPgPool = getRootPgPool(app);

      const {
        rows: [row],
      } = await rootPgPool.query(
        "select * from app_public.projects where id = $1",
        [data.documentName],
      );

      if (!row) {
        throw new Error(`Project ${data.documentName} not found`);
      }

      const organizationId = row.organization_id;
      const projectId = row.id;
      let dbDocument = row.document;

      if (!dbDocument) {
        const yDoc = YjsState.createEmptyState();
        const update = Y.encodeStateAsUpdate(yDoc);

        dbDocument = update;
        await rootPgPool.query(
          "update app_public.projects set document = $1 where id = $2",
          [update, data.documentName],
        );
      }

      if (dbDocument) {
        Y.applyUpdate(data.document, dbDocument);
      }

      // Before plugins load, so their changes are recorded too
      if (recorder && !row.is_temporary) {
        void recorder.startRecording(projectId, data.document);
      }
      /**
       * Handle hooks & everything needed for the Yjs State
       */
      const document = data.document;
      const state = document.getMap() as YState;

      try {
        YjsState.handleYjsDocumentLoad({
          document,
          documentName: data.documentName,
          state,
          serverPluginApi,
          disposableDocumentManager,
          organizationId,
          projectId,
          onPluginDeleted: (pluginId) => {
            void unlinkDeletedPlugin(app, projectId, document, pluginId);
          },
        });

        await loadOrganizationSync(
          rootPgPool,
          data.documentName,
          document,
          organizationId,
          row.name,
        );

        await bridgeProjectIfEligible(rootPgPool, projectId, document);
      } catch (err) {
        // A failed load is never unloaded, so its recording would run on, and
        // its organization sync would keep it registered
        recorder?.discard(projectId);
        await forgetOrganizationSync(data.documentName, document);
        throw err;
      }

      linkDocumentMedia(app, projectId, document).catch((err) =>
        logger.error({ err, projectId }, "Failed to link the document's media"),
      );
    },
    // Track how long a renderer stays open
    connected: async (data) => {
      await startRendererSession({
        app,
        socketId: data.socketId,
        projectId: data.documentName,
        screenId: data.context.screen_id ?? null,
        sessionId: data.context.session_id ?? null,
        userAgent: data.requestHeaders.get("user-agent"),
        params: parseRendererSessionParams(data.requestParameters),
      });
    },
    onDisconnect: async (data) => {
      await endRendererSession({
        app,
        socketId: data.socketId,
        projectId: data.documentName,
        params: parseRendererSessionParams(data.requestParameters),
      });
    },
    // Signal heartbeat to screens
    onChange: async (data) => {
      const ctx = data.context ?? {};
      const rootPgPool = getRootPgPool(app);

      // Handle guest
      if (ctx.screen_guest_session_id) {
        const guestId = ctx.screen_guest_session_id;
        const screenId = ctx.screen_id ?? null;

        // Update guest's last_seen_at
        if (throttleHeartbeatCanBump(`guest-session:${guestId}`)) {
          rootPgPool
            .query(
              "update app_public.screen_guest_sessions set last_seen_at = now() where id = $1 and last_seen_at < now() - interval '15 seconds'",
              [guestId],
            )
            .catch((err) => {
              logger.warn({ err }, "Failed to bump guest last_seen_at");
            });
        }
        if (screenId && throttleHeartbeatCanBump(`guest-hb:${screenId}`)) {
          rootPgPool
            .query(
              `insert into app_public.screen_heartbeats (screen_id, last_seen_by_guest_at)
               values ($1, now())
               on conflict (screen_id) do update
                 set last_seen_by_guest_at = excluded.last_seen_by_guest_at
                 where coalesce(screen_heartbeats.last_seen_by_guest_at, '-infinity'::timestamptz)
                       < now() - interval '15 seconds'`,
              [screenId],
            )
            .catch((err) => {
              logger.warn({ err }, "Failed to bump screen heartbeat (guest)");
            });
        }
        return;
      }

      // Handle admin
      if (ctx.session_id) {
        const key = `admin-hb:${ctx.session_id}:${data.documentName}`;
        if (!throttleHeartbeatCanBump(key)) return;
        rootPgPool
          .query(
            `insert into app_public.screen_heartbeats (screen_id, last_seen_by_admin_at)
             select s.id, now()
             from app_public.screens s
             where s.current_project_id = $1
             on conflict (screen_id) do update
               set last_seen_by_admin_at = excluded.last_seen_by_admin_at
               where coalesce(screen_heartbeats.last_seen_by_admin_at, '-infinity'::timestamptz)
                     < now() - interval '15 seconds'`,
            [data.documentName],
          )
          .catch((err) => {
            logger.warn({ err }, "Failed to bump screen heartbeat (admin)");
          });
        return;
      }

      // Handle heartbeat for public projects
      if (throttleHeartbeatCanBump(`public-hb:${data.documentName}`)) {
        rootPgPool
          .query(
            `insert into app_public.screen_heartbeats (screen_id, last_seen_by_guest_at)
             select s.id, now()
             from app_public.screens s
             join app_public.projects p on p.id = s.current_project_id
             where s.current_project_id = $1
               and p.is_public is true
             on conflict (screen_id) do update
               set last_seen_by_guest_at = excluded.last_seen_by_guest_at
               where coalesce(screen_heartbeats.last_seen_by_guest_at, '-infinity'::timestamptz)
                     < now() - interval '15 seconds'`,
            [data.documentName],
          )
          .catch((err) => {
            logger.warn(
              { err },
              "Failed to bump screen heartbeat (public guest)",
            );
          });
      }
    },
    beforeUnloadDocument: async (data) => {
      await recorder?.flushForUnload(data.documentName);
    },
    afterUnloadDocument: async (data) => {
      disposableDocumentManager.disposeDocument(data.documentName);
      await forgetOrganizationSync(data.documentName);

      await unbridgeProject(data.documentName);

      // Clean up temporary demo projects once they have no active connections,
      // but only after a grace period so a quick reconnect doesn't lose them.
      const rootPgPool = getRootPgPool(app);
      const documentName = data.documentName;

      cancelPendingDemoProjectDeletion(documentName);

      const timer = setTimeout(async () => {
        pendingDemoProjectDeletions.delete(documentName);

        // Bail out if the document got reopened in the meantime.
        if (hocuspocus.documents.has(documentName)) {
          return;
        }

        try {
          const { rowCount } = await rootPgPool.query(
            `delete from app_public.projects
             where id = $1
               and is_temporary = true
               and organization_id = (
                 select id from app_public.organizations where slug = 'demo'
               )`,
            [documentName],
          );
          if (rowCount && rowCount > 0) {
            logger.info(
              { projectId: documentName },
              "Deleted temporary demo project after grace period",
            );
          }
        } catch (err) {
          logger.error(
            { err, projectId: documentName },
            "Failed to delete temporary demo project after grace period",
          );
        }
      }, DEMO_PROJECT_DELETE_GRACE_PERIOD_MS);
      timer.unref?.();

      pendingDemoProjectDeletions.set(documentName, timer);
    },
  });

  const webSocketServer = new WebSocketServer({ noServer: true });
  const websocketMiddlewares = getWebsocketMiddlewares(app);

  webSocketServer.on(
    "connection",
    async (incoming: WebSocket, request: OurRequest) => {
      incoming.on("error", (error) => {
        /**
         * Handle a ws instance error, which is required to prevent
         * the server from crashing when one happens
         * See https://github.com/websockets/ws/issues/1777#issuecomment-660803472
         * @private
         */
        console.log("Error emitted from webSocket instance:");
        console.log(error);
      });

      const earlyCloses: Array<{ code: number; reason: string }> = [];
      const recordEarlyClose = (code: number, reason: Buffer) => {
        earlyCloses.push({ code, reason: reason.toString() });
      };
      incoming.on("close", recordEarlyClose);

      try {
        const dummyRes = new ServerResponse(request);

        await applyMiddleware(
          websocketMiddlewares as Middleware<IncomingMessage, ServerResponse>[],
          request,
          dummyRes,
        );

        const sessionId = request.user?.session_id ?? null;
        const screenGuestSessionId =
          request.session?.screenGuestSession?.id ?? null;
        const screenId = request.session?.screenGuestSession?.screenId ?? null;

        // Since v4, hooks receive a web-standard `Request`/`Headers` instead of
        // Node's `IncomingMessage`, so we adapt the upgrade request here.
        const isSecure = (request.socket as TLSSocket).encrypted === true;
        const url = new URL(
          request.url ?? "/",
          `${isSecure ? "https" : "http"}://${request.headers.host ?? "localhost"}`,
        );
        const headers = new Headers();
        for (const [key, value] of Object.entries(request.headers)) {
          if (Array.isArray(value)) {
            for (const entry of value) {
              headers.append(key, entry);
            }
          } else if (value !== undefined) {
            headers.set(key, value);
          }
        }

        const clientConnection = hocuspocus.handleConnection(
          incoming as unknown as WebSocketLike,
          new Request(url, { headers }),
          {
            session_id: sessionId,
            screen_guest_session_id: screenGuestSessionId,
            screen_id: screenId,
            is_cloud_bridge: url.searchParams.get("cloud_bridge") === "1",
          },
        );

        incoming.on("message", (data: RawData) => {
          clientConnection.handleMessage(toUint8Array(data));
        });
        incoming.off("close", recordEarlyClose);
        incoming.on("close", (code, reason) => {
          clientConnection.handleClose({
            code,
            reason: reason.toString(),
          } as Parameters<typeof clientConnection.handleClose>[0]);
        });

        if (earlyCloses.length > 0) {
          // Client hung up while we were authenticating.
          for (const close of earlyCloses) {
            clientConnection.handleClose(
              close as Parameters<typeof clientConnection.handleClose>[0],
            );
          }
        } else {
          incoming.resume();
        }
      } catch (err) {
        logger.error({ err }, "Error handling WebSocket connection");
        try {
          incoming.resume();
          incoming.close(4500, "Internal server error");
        } catch {
          incoming.terminate();
        }
      }
    },
  );

  const hocuspocusUpgradeHandler = async (
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => {
    webSocketServer.handleUpgrade(req, socket, head, (ws) => {
      // Pause it and resume it later so that we can be sure handlers are attached
      // before anything else happens. Otherwise, this becomes a race condition
      // and cause an infinite loading
      ws.pause();
      webSocketServer.emit("connection", ws, req);
    });
  };

  const upgradeHandlers = getUpgradeHandlers(app);
  upgradeHandlers.push({
    name: "Hocuspocus",
    check(req) {
      return req.url?.includes("/wlink") ?? false;
    },
    upgrade: hocuspocusUpgradeHandler,
  });
}

const toUint8Array = (data: RawData): Uint8Array => {
  if (Array.isArray(data)) {
    return new Uint8Array(Buffer.concat(data));
  }
  if (Buffer.isBuffer(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new Uint8Array(data);
};

const applyMiddleware = async (
  middlewares: Array<Middleware<IncomingMessage, ServerResponse>> = [],
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> => {
  for (const middleware of middlewares) {
    await new Promise<void>((resolve, reject): void => {
      middleware(req, res, (err) => (err ? reject(err) : resolve()));
    });
  }
};

interface OurRequest extends IncomingMessage {
  user?: { session_id: string };
  session?: {
    screenGuestSession?: {
      id?: string | null;
      screenId?: string | null;
    } | null;
  };
}
