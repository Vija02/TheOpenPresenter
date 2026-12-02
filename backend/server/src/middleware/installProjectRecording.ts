import { logger } from "@repo/observability";
import { Express, Request, Response } from "express";

import {
  listOrganizationSessions,
  loadReplayWindow,
} from "../recording/replay";
import { withUserPgPool } from "../utils/withUserPgPool";
import { getRootPgPool } from "./installDatabasePools";

const MAX_WINDOW_MS = 12 * 60 * 60_000;
const MAX_SESSIONS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const projectForRequest = async (
  app: Express,
  req: Request,
  res: Response,
): Promise<string | null> => {
  const projectId = req.query.projectId;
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
  const row = await withUserPgPool(app, sessionId, async (client) => {
    const { rows } = await client.query(
      `select p.id from app_public.projects p
         join app_public.organizations o on o.id = p.organization_id
        where p.id = $1 and o.experimental_features_enabled
          and p.organization_id in
            (select app_public.current_user_member_organization_ids())`,
      [projectId],
    );
    return rows[0];
  });
  if (!row) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  return projectId;
};

const parseDate = (value: unknown) => {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const organizationForRequest = async (
  app: Express,
  req: Request,
  res: Response,
): Promise<string | null> => {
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
      `select o.id from app_public.organizations o
        where o.slug = $1 and o.experimental_features_enabled
          and o.id in (select app_public.current_user_member_organization_ids())`,
      [slug],
    );
    return rows[0];
  });
  if (!row) {
    res.status(404).json({ error: "Organization not found" });
    return null;
  }
  return row.id as string;
};

export default (app: Express) => {
  app.get("/projectRecording/organizationSessions", async (req, res) => {
    try {
      const organizationId = await organizationForRequest(app, req, res);
      if (!organizationId) return;
      const sessions = await listOrganizationSessions(
        getRootPgPool(app),
        organizationId,
        MAX_SESSIONS,
      );
      res.json({ sessions });
    } catch (err) {
      logger.error({ err }, "Failed to list organization recordings");
      res.status(500).json({ error: "Failed to list recordings" });
    }
  });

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

      const window = await loadReplayWindow(
        getRootPgPool(app),
        projectId,
        from,
        to,
      );
      res.json({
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
    } catch (err) {
      logger.error({ err }, "Failed to load recording window");
      res.status(500).json({ error: "Failed to load recording" });
    }
  });
};
