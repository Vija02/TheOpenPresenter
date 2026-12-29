import { cloud, recording } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { json } from "body-parser";
import { Express, Request, Response } from "express";

import {
  dismissPastSessions,
  keepPastSessions,
  listPastSessions,
  listReviewSessions,
} from "../recording/pastSessions";
import { adminUserId } from "../utils/adminUserId";
import { withUserPgPool } from "../utils/withUserPgPool";
import { getRootPgPool } from "./installDatabasePools";

const MAX_WINDOW_MS = 12 * 60 * 60_000;
const MAX_SESSIONS = 200;
const MAX_PAST_SESSIONS = 100;
const MAX_REVIEW_SESSIONS = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const memberProject = async (
  app: Express,
  req: Request,
  res: Response,
  projectId: unknown,
): Promise<{ projectId: string; userId: string } | null> => {
  if (typeof projectId !== "string" || !projectId) {
    res.status(400).json({ error: "projectId is required" });
    return null;
  }
  if (!UUID.test(projectId)) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  const sessionId = req.user?.session_id;
  if (!sessionId) {
    res.status(401).json({ error: "Not authenticated" });
    return null;
  }
  const member = await withUserPgPool(app, sessionId, async (client) => {
    const { rows } = await client.query(
      `select app_public.current_user_id() as user_id,
              array(select app_public.current_user_member_organization_ids())
                as organization_ids`,
    );
    return rows[0] as { user_id: string | null; organization_ids: string[] };
  });
  // Root, as RLS hides deleted projects, whose recordings still play and sync
  const {
    rows: [row],
  } = await getRootPgPool(app).query(
    `select p.id from app_public.projects p
      where p.id = $1 and p.organization_id = any($2::uuid[])`,
    [projectId, member?.organization_ids ?? []],
  );
  if (!row || !member?.user_id) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  return { projectId, userId: member.user_id };
};

const projectForRequest = async (app: Express, req: Request, res: Response) =>
  (await memberProject(app, req, res, req.query.projectId))?.projectId ?? null;

const cursor = (value: unknown) =>
  typeof value === "string" && /^\d{1,18}$/.test(value) ? value : "0";

const parseDate = (value: unknown) => {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const organizationForRequest = async (
  app: Express,
  req: Request,
  res: Response,
): Promise<{ organizationId: string; userId: string } | null> => {
  const slug = req.query.organizationSlug;
  if (typeof slug !== "string" || !slug) {
    res.status(400).json({ error: "organizationSlug is required" });
    return null;
  }
  const sessionId = req.user?.session_id;
  if (!sessionId) {
    res.status(401).json({ error: "Not authenticated" });
    return null;
  }
  const row = await withUserPgPool(app, sessionId, async (client) => {
    const { rows } = await client.query(
      `select o.id, app_public.current_user_id() as user_id
         from app_public.organizations o
        where o.slug = $1
          and o.id in (select app_public.current_user_member_organization_ids())`,
      [slug],
    );
    return rows[0];
  });
  if (!row) {
    res.status(404).json({ error: "Organization not found" });
    return null;
  }
  return { organizationId: row.id, userId: row.user_id };
};

const parseIds = (value: unknown): string[] | null =>
  Array.isArray(value) &&
  value.length <= MAX_PAST_SESSIONS &&
  value.every((id) => typeof id === "string" && UUID.test(id))
    ? value
    : null;

// Deleted ones too: a recording still syncs after its project is deleted
const visibleProjects = async (
  app: Express,
  sessionId: string,
  ids: string[],
) => {
  const organizationIds = await withUserPgPool(
    app,
    sessionId,
    async (client) => {
      const { rows } = await client.query(
        `select array(select app_public.current_user_member_organization_ids()) as ids`,
      );
      return rows[0].ids as string[];
    },
  );
  const { rows } = await getRootPgPool(app).query(
    `select id from app_public.projects
      where id = any($1::uuid[]) and organization_id = any($2::uuid[])`,
    [ids, organizationIds],
  );
  return rows.map((r) => r.id as string);
};

const installRecordingSync = (app: Express) => {
  app.post(
    cloud.RECORDING_HEADS_PATH,
    json({ limit: "1mb" }),
    async (req, res) => {
      try {
        const sessionId = req.user?.session_id;
        if (!sessionId) {
          res.status(401).json({ error: "Not authenticated" });
          return;
        }
        const requested: unknown[] = Array.isArray(req.body?.projectIds)
          ? req.body.projectIds.slice(0, cloud.RECORDING_HEADS_PROJECTS)
          : [];
        const ids = requested.filter(
          (id): id is string => typeof id === "string" && UUID.test(id),
        );
        const visible = await visibleProjects(app, sessionId, ids);
        const body: cloud.RecordingHeadsResponse = {
          now: new Date().toISOString(),
          heads: await cloud.recordingHeads(getRootPgPool(app), visible),
        };
        res.json(body);
      } catch (err) {
        logger.error({ err }, "Failed to serve recording heads");
        res.status(500).json({ error: "Failed to load recordings" });
      }
    },
  );

  app.get(cloud.RECORDING_PULL_PATH, async (req, res) => {
    try {
      const member = await memberProject(app, req, res, req.query.projectId);
      if (!member) return;
      const page = await cloud.recordingsAfter(
        getRootPgPool(app),
        member.projectId,
        {
          update: cursor(req.query.afterUpdate),
          checkpoint: cursor(req.query.afterCheckpoint),
        },
        cloud.cloudSyncOriginFromHeaders(req.headers),
      );
      res.json(page);
    } catch (err) {
      logger.error({ err }, "Failed to serve recordings for sync");
      res.status(500).json({ error: "Failed to load recordings" });
    }
  });

  app.post(
    cloud.RECORDING_PUSH_PATH,
    json({ limit: "64mb" }),
    async (req, res) => {
      try {
        // Studios always send their connection id
        const studio = cloud.cloudSyncOriginFromHeaders(req.headers);
        const body = cloud.parseRecordingPush(req.body);
        if (!studio || !body) {
          res.status(400).json({ error: "Invalid recordings" });
          return;
        }
        const member = await memberProject(app, req, res, body.projectId);
        if (!member) return;
        await cloud.storeSyncedRecordings(
          getRootPgPool(app),
          member.projectId,
          body.updates,
          body.checkpoints,
          { studio, userId: member.userId },
        );
        res.json({ now: new Date().toISOString() });
      } catch (err) {
        logger.error({ err }, "Failed to store synced recordings");
        res.status(500).json({ error: "Failed to store recordings" });
      }
    },
  );
};

const toWindowResponse = (window: recording.ReplayWindow) => ({
  checkpoint: window.checkpoint && {
    at: window.checkpoint.at,
    state: window.checkpoint.state.toString("base64"),
  },
  updates: window.updates.map((u) => ({
    at: u.at,
    author: u.author,
    source: u.source,
    update: u.update.toString("base64"),
  })),
  truncated: window.truncated,
});

const installReview = (app: Express) => {
  const pool = getRootPgPool(app);

  app.use("/projectRecording/review", async (req, res, next) => {
    try {
      const adminId = await adminUserId(pool, req.user?.session_id);
      if (!adminId) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.locals.adminId = adminId;
      next();
    } catch (err) {
      logger.error({ err }, "Failed to check for an admin");
      res.status(500).json({ error: "Failed to load sessions" });
    }
  });

  const sessionForRequest = async (req: Request, res: Response) => {
    const { id } = req.params;
    const [session] =
      id && UUID.test(id)
        ? await listReviewSessions(pool, { id, limit: 1 })
        : [];
    if (!session) res.status(404).json({ error: "Session not found" });
    return session ?? null;
  };

  app.get("/projectRecording/review/sessions", async (_req, res) => {
    try {
      const sessions = await listReviewSessions(pool, {
        limit: MAX_REVIEW_SESSIONS,
      });
      res.json({ sessions });
    } catch (err) {
      logger.error({ err }, "Failed to list sessions to review");
      res.status(500).json({ error: "Failed to load sessions" });
    }
  });

  app.get("/projectRecording/review/sessions/:id", async (req, res) => {
    try {
      const session = await sessionForRequest(req, res);
      if (session) res.json({ session });
    } catch (err) {
      logger.error({ err }, "Failed to load a session to review");
      res.status(500).json({ error: "Failed to load the session" });
    }
  });

  app.get("/projectRecording/review/sessions/:id/window", async (req, res) => {
    try {
      const session = await sessionForRequest(req, res);
      if (!session) return;
      logger.info(
        {
          adminId: res.locals.adminId,
          guessId: session.id,
          projectId: session.projectId,
        },
        "Admin is reviewing a session",
      );
      const window = await recording.loadReplayWindow(
        pool,
        session.projectId,
        session.startedAt,
        session.endedAt,
      );
      res.json(toWindowResponse(window));
    } catch (err) {
      logger.error({ err }, "Failed to load a session to review");
      res.status(500).json({ error: "Failed to load the session" });
    }
  });
};

export default (app: Express) => {
  installRecordingSync(app);
  installReview(app);

  app.get("/projectRecording/organizationSessions", async (req, res) => {
    try {
      const member = await organizationForRequest(app, req, res);
      if (!member) return;
      const sessions = await recording.listOrganizationSessions(
        getRootPgPool(app),
        member.organizationId,
        MAX_SESSIONS,
      );
      res.json({ sessions });
    } catch (err) {
      logger.error({ err }, "Failed to list organization recordings");
      res.status(500).json({ error: "Failed to list recordings" });
    }
  });

  // The replay page's project, by root: RLS hides a deleted one
  app.get("/projectRecording/project", async (req, res) => {
    try {
      const member = await organizationForRequest(app, req, res);
      if (!member) return;
      const slug = req.query.projectSlug;
      if (typeof slug !== "string" || !slug) {
        res.status(400).json({ error: "projectSlug is required" });
        return;
      }
      const {
        rows: [project],
      } = await getRootPgPool(app).query(
        `select p.id, p.name, p.is_public as "isPublic",
                p.created_at as "createdAt", p.target_date as "targetDate",
                o.id as "organizationId",
                upper(o.organization_type::text) as "organizationType",
                o.experimental_features_enabled as "experimentalFeaturesEnabled"
           from app_public.projects p
           join app_public.organizations o on o.id = p.organization_id
          where p.organization_id = $1 and p.slug = $2`,
        [member.organizationId, slug],
      );
      if (!project) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      res.json({ project });
    } catch (err) {
      logger.error({ err }, "Failed to load a recorded project");
      res.status(500).json({ error: "Failed to load the project" });
    }
  });

  app.get("/projectRecording/pastSessions", async (req, res) => {
    try {
      const member = await organizationForRequest(app, req, res);
      if (!member) return;
      const sessions = await listPastSessions(
        getRootPgPool(app),
        member.organizationId,
        MAX_PAST_SESSIONS,
      );
      res.json({ sessions });
    } catch (err) {
      logger.error({ err }, "Failed to list past sessions");
      res.status(500).json({ error: "Failed to load past recordings" });
    }
  });

  app.post("/projectRecording/pastSessions", json(), async (req, res) => {
    try {
      const member = await organizationForRequest(app, req, res);
      if (!member) return;
      const ids = parseIds(req.body?.ids);
      if (!ids) {
        res.status(400).json({ error: "ids is invalid" });
        return;
      }
      const added = await keepPastSessions(
        getRootPgPool(app),
        member.organizationId,
        member.userId,
        ids,
      );
      res.json({ added });
    } catch (err) {
      logger.error({ err }, "Failed to add past sessions");
      res.status(500).json({ error: "Failed to add recordings" });
    }
  });

  app.post(
    "/projectRecording/pastSessions/dismiss",
    json(),
    async (req, res) => {
      try {
        const member = await organizationForRequest(app, req, res);
        if (!member) return;
        const ids = parseIds(req.body?.ids);
        if (!ids) {
          res.status(400).json({ error: "ids is invalid" });
          return;
        }
        await dismissPastSessions(
          getRootPgPool(app),
          member.organizationId,
          ids,
        );
        res.json({});
      } catch (err) {
        logger.error({ err }, "Failed to dismiss past sessions");
        res.status(500).json({ error: "Failed to dismiss recordings" });
      }
    },
  );

  app.get("/projectRecording/window", async (req, res) => {
    try {
      const from = parseDate(req.query.from);
      const to = parseDate(req.query.to);
      if (!from || !to || to < from || +to - +from > MAX_WINDOW_MS) {
        res.status(400).json({ error: "from and to must span up to 12h" });
        return;
      }
      const projectId = await projectForRequest(app, req, res);
      if (!projectId) return;

      const window = await recording.loadReplayWindow(
        getRootPgPool(app),
        projectId,
        from,
        to,
      );
      res.json(toWindowResponse(window));
    } catch (err) {
      logger.error({ err }, "Failed to load recording window");
      res.status(500).json({ error: "Failed to load recording" });
    }
  });
};
