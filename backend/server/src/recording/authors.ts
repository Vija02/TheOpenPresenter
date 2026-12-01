import type { Pool } from "pg";

import { AUTO_LOGIN_USERNAME } from "../autoLoginUser";
import type { AuthorKey } from "./projectRecorder";

export type ResolvedAuthor = {
  userId: string | null;
  screenId: string | null;
  cloudUserId: string | null;
  name: string | null;
};

type SessionUser = { userId: string; isAutoLogin: boolean };
type CloudUser = { id: string | null; name: string | null };

const CLOUD_USER_TTL_MS = 60_000;
const SESSION_TTL_MS = 10 * 60_000;
const MAX_CACHED = 5_000;

/** The studio runs everyone as the auto-login user: credit its cloud account instead */
export class AuthorResolver {
  private readonly sessions = new Map<
    string,
    { at: number; user: SessionUser }
  >();
  private readonly cloudUsers = new Map<
    string,
    { at: number; user: CloudUser }
  >();

  constructor(private readonly pool: Pool) {}

  async resolve(projectId: string, author: AuthorKey): Promise<ResolvedAuthor> {
    const none: ResolvedAuthor = {
      userId: null,
      screenId: author.screenId,
      cloudUserId: null,
      name: null,
    };
    if (!author.sessionId) return none;

    const user = await this.sessionUser(author.sessionId);
    if (!user) return none;
    if (!user.isAutoLogin) return { ...none, userId: user.userId };

    const cloud = await this.cloudUser(projectId);
    return {
      ...none,
      userId: user.userId,
      cloudUserId: cloud.id,
      name: cloud.name,
    };
  }

  private async sessionUser(sessionId: string): Promise<SessionUser | null> {
    const cached = this.sessions.get(sessionId);
    if (cached && Date.now() - cached.at < SESSION_TTL_MS) return cached.user;
    const {
      rows: [row],
    } = await this.pool.query<{ id: string; username: string }>(
      `select u.id, u.username
         from app_private.sessions s
         join app_public.users u on u.id = s.user_id
        where s.uuid = $1`,
      [sessionId],
    );
    if (!row) return null;
    const user = {
      userId: row.id,
      isAutoLogin:
        process.env.AUTO_LOGIN === "1" && row.username === AUTO_LOGIN_USERNAME,
    };
    if (this.sessions.size >= MAX_CACHED) this.sessions.clear();
    this.sessions.set(sessionId, { at: Date.now(), user });
    return user;
  }

  private async cloudUser(projectId: string): Promise<CloudUser> {
    const cached = this.cloudUsers.get(projectId);
    if (cached && Date.now() - cached.at < CLOUD_USER_TTL_MS) {
      return cached.user;
    }
    const {
      rows: [row],
    } = await this.pool.query<{
      cloud_user_id: string | null;
      cloud_user_name: string | null;
    }>(
      `select cc.cloud_user_id, cc.cloud_user_name
         from app_public.projects p
         join app_public.cloud_connections cc on cc.id = p.cloud_connection_id
        where p.id = $1`,
      [projectId],
    );
    const user = {
      id: row?.cloud_user_id ?? null,
      name: row?.cloud_user_name ?? null,
    };
    if (this.cloudUsers.size >= MAX_CACHED) this.cloudUsers.clear();
    this.cloudUsers.set(projectId, { at: Date.now(), user });
    return user;
  }
}
