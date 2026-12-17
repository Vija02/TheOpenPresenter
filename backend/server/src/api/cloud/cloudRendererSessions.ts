import { cloud } from "@repo/backend-shared";
import { gql, makeExtendSchemaPlugin } from "graphile-utils";

import { OurGraphQLContext } from "../../graphile.config";
import { memberOrganizationId } from "./cloudLiveSync";

export const cloudRendererSessions = makeExtendSchemaPlugin(() => ({
  typeDefs: gql`
    extend type Mutation {
      cloudRendererSessionsPush(
        organizationSlug: String!
        sessions: JSON!
      ): Boolean!
    }
  `,
  resolvers: {
    Mutation: {
      async cloudRendererSessionsPush(
        _mutation: unknown,
        args: {
          organizationSlug: string;
          sessions: cloud.SyncedRendererSession[];
        },
        context: OurGraphQLContext,
      ) {
        const organizationId = await memberOrganizationId(
          context,
          args.organizationSlug,
        );
        const {
          rows: [{ user_id }],
        } = await context.pgClient.query(
          "select app_public.current_user_id() as user_id",
        );
        // The user's own role can't write to app_private
        await cloud.storePushedRendererSessions(
          context.rootPgPool,
          organizationId,
          user_id,
          args.sessions,
        );
        return true;
      },
    },
  },
}));
