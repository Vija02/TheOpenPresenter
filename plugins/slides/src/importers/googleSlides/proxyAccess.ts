import type { ServerPluginApi } from "@repo/base-plugin/server";

import { pluginName } from "../../consts";

type ProxyRequest = { user?: { session_id?: string }; session?: unknown };
type GuestSession = { screenGuestSession?: { id?: string | null } | null };

/** The same check the document websocket makes */
export const canViewProject = async (
  serverPluginApi: ServerPluginApi,
  req: ProxyRequest,
  projectId: string,
): Promise<boolean> => {
  const db = serverPluginApi.getPluginDb(pluginName, {
    sessionId: req.user?.session_id ?? null,
    screenGuestSessionId:
      (req.session as GuestSession | undefined)?.screenGuestSession?.id ?? null,
  });
  const { rows } = await db.query(
    `select 1 from app_public.projects where id = $1
     union all
     select 1 from app_public.users
      where id = app_public.current_user_id() and is_admin`,
    [projectId],
  );
  return rows.length > 0;
};
