import { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { becomeRoot, becomeUser, createUsers, withRootDb } from "../../helpers";

let seq = 0;
const unique = (prefix: string) => `${prefix}-${Date.now()}-${++seq}`;

const categoryNames = async (client: PoolClient, orgId: string) => {
  await becomeRoot(client);
  const { rows } = await client.query(
    `select name from app_public.categories where organization_id = $1 order by name`,
    [orgId],
  );
  return rows.map((r) => r.name);
};

describe("create_organization default categories", () => {
  it("adds the usual categories by default", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [church],
      } = await client.query(
        `select * from app_public.create_organization($1, 'Church', 'church')`,
        [unique("church")],
      );
      expect(await categoryNames(client, church.id)).toEqual([
        "Sunday Morning",
      ]);
    }));

  it("gives non-religious orgs none", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [venue],
      } = await client.query(
        `select * from app_public.create_organization($1, 'Venue', 'venue')`,
        [unique("venue")],
      );
      expect(await categoryNames(client, venue.id)).toEqual([]);
    }));

  it("leaves them out when asked, without affecting the next org", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [empty],
      } = await client.query(
        `select * from app_public.create_organization($1, 'Empty', 'church', true, false)`,
        [unique("empty")],
      );
      expect(await categoryNames(client, empty.id)).toEqual([]);

      // Same transaction: the skip must not carry over
      await becomeUser(client, user.id);
      const {
        rows: [church],
      } = await client.query(
        `select * from app_public.create_organization($1, 'Church', 'church')`,
        [unique("church")],
      );
      expect(await categoryNames(client, church.id)).toEqual([
        "Sunday Morning",
      ]);
    }));
});
