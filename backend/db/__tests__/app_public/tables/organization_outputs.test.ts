import { describe, expect, it } from "vitest";

import {
  becomeUser,
  createOrganizations,
  createUsers,
  withRootDb,
} from "../../helpers";

describe("organization_outputs", () => {
  it("is saved and deleted by members, keeping Main", () =>
    withRootDb(async (client) => {
      const [member, outsider] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      const save = (key: string, name: string) =>
        client.query(
          `select app_public.save_organization_output($1, $2, $3)`,
          [org.id, key, { name, layout: {} }],
        );
      const remove = (key: string) =>
        client.query(`select app_public.delete_organization_output($1, $2)`, [
          org.id,
          key,
        ]);

      await save("1", "Main");
      await save("a", "Stage");
      await remove("a");
      await save("a", "Too late");
      await client.query("savepoint main");
      await expect(remove("1")).rejects.toThrow(/Main can't be deleted/);
      await client.query("rollback to savepoint main");

      const { rows } = await client.query(
        `select key, output->>'name' as name, deleted_at is not null as deleted
         from app_public.organization_outputs order by key`,
      );
      expect(rows).toEqual([
        { key: "1", name: "Main", deleted: false },
        { key: "a", name: "Stage", deleted: true },
      ]);

      await becomeUser(client, outsider.id);
      const { rowCount } = await client.query(
        `select 1 from app_public.organization_outputs`,
      );
      expect(rowCount).toBe(0);
      await client.query("savepoint outsider");
      await expect(save("b", "Mine")).rejects.toThrow(/Only members/);
      await client.query("rollback to savepoint outsider");
    }));
});
