import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import {
  becomeRoot,
  becomeUser,
  createOrganizations,
  createUsers,
  withRootDb,
} from "../../helpers";

const createTake = async (client: PoolClient, organizationId: string) => {
  const {
    rows: [project],
  } = await client.query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday-' || substr(md5(random()::text), 1, 8), 'Sunday')
     returning id`,
    [organizationId],
  );
  const {
    rows: [take],
  } = await client.query(
    `insert into app_public.capture_takes (organization_id, project_id)
     values ($1, $2) returning id`,
    [organizationId, project.id],
  );
  return take.id as string;
};

const insertMix = (
  client: PoolClient,
  organizationId: string,
  takeId: string,
  name = "Band up",
) =>
  client.query(
    `insert into app_public.capture_mixes (organization_id, take_id, name, mix)
     values ($1, $2, $3, '{"version": 1, "audio": {"channels": {}}}')
     returning id, created_by`,
    [organizationId, takeId, name],
  );

describe("capture_mixes", () => {
  it("is shared with the organization's members", () =>
    withRootDb(async (client) => {
      const [member, other, outsider] = await createUsers(client, 3);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      await client.query(
        `insert into app_public.organization_memberships (organization_id, user_id)
         values ($1, $2)`,
        [org.id, other.id],
      );
      const takeId = await createTake(client, org.id);

      await becomeUser(client, member.id);
      const {
        rows: [mix],
      } = await insertMix(client, org.id, takeId);
      expect(mix.created_by).toBe(member.id);

      await becomeUser(client, other.id);
      await client.query(
        `update app_public.capture_mixes
            set name = 'Vocals up', made_default_at = now() where id = $1`,
        [mix.id],
      );
      const { rows } = await client.query(
        `select name, made_default_at is not null as is_default
           from app_public.capture_mixes`,
      );
      expect(rows).toEqual([{ name: "Vocals up", is_default: true }]);

      await becomeUser(client, outsider.id);
      const { rowCount: seen } = await client.query(
        `select 1 from app_public.capture_mixes`,
      );
      expect(seen).toBe(0);
      const { rowCount: removed } = await client.query(
        `delete from app_public.capture_mixes where id = $1`,
        [mix.id],
      );
      expect(removed).toBe(0);

      await becomeUser(client, other.id);
      await client.query(`delete from app_public.capture_mixes where id = $1`, [
        mix.id,
      ]);
      const { rowCount: left } = await client.query(
        `select 1 from app_public.capture_mixes`,
      );
      expect(left).toBe(0);
    }));

  it("can't be added to another organization's recording", () =>
    withRootDb(async (client) => {
      const [member, outsider] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org, otherOrg] = await createOrganizations(client, 2);
      await becomeRoot(client);
      await client.query(
        `insert into app_public.organization_memberships (organization_id, user_id)
         values ($1, $2)`,
        [otherOrg.id, outsider.id],
      );
      const takeId = await createTake(client, org.id);

      await becomeUser(client, outsider.id);
      await client.query("savepoint outsider");
      await expect(insertMix(client, org.id, takeId)).rejects.toThrow(
        /row-level security/,
      );
      await client.query("rollback to savepoint outsider");
      // Filed under their own organization, pointing at someone else's take
      await expect(insertMix(client, otherOrg.id, takeId)).rejects.toThrow(
        /row-level security/,
      );
    }));

  it("can't be passed off as someone else's", () =>
    withRootDb(async (client) => {
      const [member, other] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      const takeId = await createTake(client, org.id);

      await becomeUser(client, member.id);
      const {
        rows: [mix],
      } = await insertMix(client, org.id, takeId);
      await client.query("savepoint mine");
      await expect(
        client.query(
          `insert into app_public.capture_mixes (organization_id, take_id, name, mix, created_by)
           values ($1, $2, 'Theirs', '{}', $3)`,
          [org.id, takeId, other.id],
        ),
      ).rejects.toThrow(/row-level security/);
      await client.query("rollback to savepoint mine");
      await expect(
        client.query(
          `update app_public.capture_mixes set created_by = $2 where id = $1`,
          [mix.id, other.id],
        ),
      ).rejects.toThrow(/permission denied/);
    }));

  it("has room for the name of a conflicted copy", () =>
    withRootDb(async (client) => {
      const [member] = await createUsers(client, 1);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      const takeId = await createTake(client, org.id);
      await becomeUser(client, member.id);
      const name = `${"a".repeat(60)} (conflicted copy)`;
      const { rowCount } = await insertMix(client, org.id, takeId, name);
      expect(rowCount).toBe(1);
    }));
});
