import { describe, expect, it } from "vitest";

import {
  becomeRoot,
  becomeUser,
  createOrganizations,
  createUsers,
  withRootDb,
} from "../../helpers";

describe("set_existing_project_to_screen", () => {
  it("picks the output, keeping it only for the same project", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      const {
        rows: [sunday, wednesday],
      } = await client.query(
        `insert into app_public.projects (organization_id, slug, name)
         values ($1, 'sunday', 'Sunday'), ($1, 'wednesday', 'Wednesday')
         returning id`,
        [org.id],
      );
      const {
        rows: [screen],
      } = await client.query(
        `insert into app_public.screens (organization_id, name, slug) values ($1, 'Stage', 'stage') returning id`,
        [org.id],
      );

      await becomeUser(client, user.id);
      const present = async (projectId: string, rendererId?: string) => {
        const {
          rows: [row],
        } = await client.query(
          `select current_project_id, current_renderer_id
           from app_public.set_existing_project_to_screen($1, $2, $3)`,
          [screen.id, projectId, rendererId ?? null],
        );
        return row;
      };

      expect(await present(sunday.id, "2")).toEqual({
        current_project_id: sunday.id,
        current_renderer_id: "2",
      });
      expect(await present(sunday.id)).toMatchObject({
        current_renderer_id: "2",
      });
      // Another project's output 2 may be something else
      expect(await present(wednesday.id)).toMatchObject({
        current_renderer_id: "1",
      });
      // Empty counts as not given
      await present(wednesday.id, "2");
      expect(await present(wednesday.id, "")).toMatchObject({
        current_renderer_id: "2",
      });
    }));
});
