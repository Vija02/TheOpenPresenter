import { logger } from "@repo/observability";
import { Request } from "express";
import { Pool } from "pg";

export type UserApp = { app: "studio" | "mobile"; version: string };

export const userAppFromUserAgent = (
  userAgent: string | undefined,
): UserApp | null => {
  if (!userAgent) return null;

  const mobile = userAgent.match(/\bTheOpenPresenterMobile\/([\w.+-]{1,50})/);
  if (mobile) return { app: "mobile", version: mobile[1]! };

  // "studio" is the package name in native-apps/studio
  const studio = userAgent.match(
    / studio\/([\w.+-]{1,50}) Chrome\/\S+ Electron\//,
  );
  if (studio) return { app: "studio", version: studio[1]! };

  return null;
};

export const recordUserApp = async (
  rootPgPool: Pool,
  req: Request,
  sessionId: string,
) => {
  const userApp = userAppFromUserAgent(req.headers?.["user-agent"]);
  if (!userApp || req.session?.impersonatorSessionId) return;

  try {
    await rootPgPool.query(
      `insert into app_private.user_apps (user_id, app, version)
       select user_id, $2, $3 from app_private.sessions where uuid = $1
       on conflict (user_id, app) do update
         set version = excluded.version, last_seen_at = now()
         where user_apps.last_seen_at < now() - interval '5 minutes'`,
      [sessionId, userApp.app, userApp.version],
    );
  } catch (err) {
    logger.warn({ err }, "Failed to record the user's app");
  }
};
