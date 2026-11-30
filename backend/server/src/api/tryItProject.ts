import { gql, makeExtendSchemaPlugin } from "graphile-utils";

import { OurGraphQLContext } from "../graphile.config";
import {
  buildDemoScenes,
  buildLyricsScenes,
  buildProjectDocument,
} from "../middleware/demoScenes";

// Built with the scene in it: adding one as a project first opens can get stuck loading
export const createTryItProject = makeExtendSchemaPlugin(() => ({
  typeDefs: gql`
    extend type Mutation {
      """
      Creates a filled-in sample project for Cue's tour.
      """
      createTryItProject(
        input: CreateTryItProjectInput!
      ): CreateTryItProjectPayload
    }

    input CreateTryItProjectInput {
      organizationId: UUID!
      slug: String!
    }

    type CreateTryItProjectPayload {
      projectId: UUID
      projectSlug: String
    }
  `,
  resolvers: {
    Mutation: {
      async createTryItProject(_mutation, args, context: OurGraphQLContext) {
        const { organizationId, slug } = args.input;
        const { pgClient, rootPgPool } = context;

        const {
          rows: [member],
        } = await pgClient.query(
          `
            select o.organization_type, app_public.current_user_id() as user_id
            from app_public.organizations o
            where o.id = $1
              and o.id in (select app_public.current_user_member_organization_ids())
          `,
          [organizationId],
        );
        if (!member) {
          throw new Error("Organization not found");
        }

        const isChurch = member.organization_type === "church";
        const name = isChurch ? "Sample service" : "Sample project";
        const scenes = isChurch
          ? // One song, so the one they add next stands out
            buildLyricsScenes({ withSongs: true, maxSongs: 1 })
          : buildDemoScenes();
        const document = await buildProjectDocument(scenes);

        const {
          rows: [project],
        } = await rootPgPool.query(
          `
            insert into app_public.projects
              (organization_id, creator_user_id, name, slug, document)
            values ($1, $2, $3, $4, $5)
            returning id, slug
          `,
          [organizationId, member.user_id, name, slug, document],
        );

        return { projectId: project.id, projectSlug: project.slug };
      },
    },
  },
}));
