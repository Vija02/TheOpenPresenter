import { Pool } from "pg";

/** The session's user, if they're an admin */
export const adminUserId = async (
  pool: Pool,
  sessionId: string | undefined,
): Promise<string | null> => {
  if (!sessionId) return null;
  const { rows } = await pool.query<{ id: string }>(
    `select u.id from app_private.sessions s
       join app_public.users u on u.id = s.user_id
      where s.uuid = $1 and u.is_admin`,
    [sessionId],
  );
  return rows[0]?.id ?? null;
};
