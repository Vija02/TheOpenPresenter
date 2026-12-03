import { CloudAccountDocument, CloudAccountQuery } from "@repo/graphql";

import { getUrqlClientFromCloudConnection } from "./urqlClientFromCloudConnection";

const TIMEOUT_MS = 10_000;

type Queryable = {
  query(text: string, params?: unknown[]): Promise<unknown>;
};

/**
 * Stores which cloud account a connection is logged in as.
 */
export const refreshCloudAccount = async (
  pg: Queryable,
  connection: { id: string; host: string; session_cookie: string },
) => {
  const res = await Promise.race([
    getUrqlClientFromCloudConnection(connection).query<CloudAccountQuery>(
      CloudAccountDocument,
      {},
    ),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error("The cloud took too long to answer")),
        TIMEOUT_MS,
      ).unref?.(),
    ),
  ]);
  if (res.error) throw res.error;
  const user = res.data?.currentUser;
  if (!user) return;
  await pg.query(
    `update app_public.cloud_connections
        set cloud_user_id = $2, cloud_user_name = $3
      where id = $1
        and (cloud_user_id, cloud_user_name) is distinct from ($2::uuid, $3::text)`,
    [connection.id, user.id, user.name || user.username],
  );
};
