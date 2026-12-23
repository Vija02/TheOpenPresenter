import { WithPgClient } from "../../types";
import { getUrqlClientFromCloudConnection } from "../urqlClientFromCloudConnection";
import { UnsupportedByCloud, queryCloud } from "./cloudQuery";

const CLOUD_PLAN = `
  query CloudPlan($organizationSlug: String!) {
    organizationBySlug(slug: $organizationSlug) {
      id
      plan
    }
  }
`;

type CloudConnection = {
  id: string;
  host: string;
  session_cookie: string;
  target_organization_slug: string;
};

/**
 * Copies the cloud organization's plan onto the connection, so a linked
 * organization is held to the same limits here, even offline.
 */
export const syncCloudPlan = async (
  withPgClient: WithPgClient,
  cloudConnection: CloudConnection,
): Promise<{ plan: string | null }> => {
  let plan: string | null;
  try {
    const { organizationBySlug } = await queryCloud<{
      organizationBySlug: { plan: string | null } | null;
    }>(getUrqlClientFromCloudConnection(cloudConnection), CLOUD_PLAN, {
      organizationSlug: cloudConnection.target_organization_slug,
    });
    if (!organizationBySlug) throw new Error("Organization not found");
    plan = organizationBySlug.plan;
  } catch (err) {
    // A cloud without plans has no limits to hold us to
    if (!(err instanceof UnsupportedByCloud)) throw err;
    plan = null;
  }

  await withPgClient((pgClient) =>
    pgClient.query(
      `update app_public.cloud_connections
          set cloud_plan = $2, cloud_plan_checked_at = now()
        where id = $1`,
      [cloudConnection.id, plan],
    ),
  );
  return { plan };
};
