import { describe, expect, it } from "vitest";

import {
  becomeRoot,
  becomeUser,
  createOrganizations,
  createUsers,
  withRootDb,
} from "../../helpers";

describe("organization_looks", () => {
  it("is readable by members only, and written by the server", () =>
    withRootDb(async (client) => {
      const [member, outsider] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      await client.query(
        `insert into app_public.organization_looks (organization_id, key, look)
         values ($1, 'confidence-2', '{"name": "Stage", "base": "confidence", "plugins": {}}')`,
        [org.id],
      );

      await becomeUser(client, member.id);
      const { rows } = await client.query(
        `select key, look->>'name' as name from app_public.organization_looks`,
      );
      expect(rows).toEqual([{ key: "confidence-2", name: "Stage" }]);
      await client.query("savepoint write");
      await expect(
        client.query(
          `insert into app_public.organization_looks (organization_id, key, look)
           values ($1, 'overlay-2', '{}')`,
          [org.id],
        ),
      ).rejects.toThrow(/permission denied/);
      await client.query("rollback to savepoint write");

      await becomeUser(client, outsider.id);
      const { rowCount } = await client.query(
        `select 1 from app_public.organization_looks`,
      );
      expect(rowCount).toBe(0);
    }));

  it("is deleted by members, leaving a tombstone", () =>
    withRootDb(async (client) => {
      const [member, outsider] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      await becomeRoot(client);
      await client.query(
        `insert into app_public.organization_looks (organization_id, key, look)
         values ($1, 'confidence-2', '{"name": "Stage", "plugins": {}}')`,
        [org.id],
      );

      await becomeUser(client, outsider.id);
      await client.query("savepoint outsider");
      await expect(
        client.query(
          `select app_public.delete_organization_look($1, 'confidence-2')`,
          [org.id],
        ),
      ).rejects.toThrow(/Only members/);
      await client.query("rollback to savepoint outsider");

      await becomeUser(client, member.id);
      await client.query(
        `select app_public.delete_organization_look($1, 'confidence-2')`,
        [org.id],
      );
      // Never saved yet
      await client.query(
        `select app_public.delete_organization_look($1, 'overlay-2')`,
        [org.id],
      );
      const { rows } = await client.query(
        `select key, deleted_at is not null as deleted
         from app_public.organization_looks order by key`,
      );
      expect(rows).toEqual([
        { key: "confidence-2", deleted: true },
        { key: "overlay-2", deleted: true },
      ]);
    }));

  it("is saved by members, without bringing back a deleted look", () =>
    withRootDb(async (client) => {
      const [member, outsider] = await createUsers(client, 2);
      await becomeUser(client, member.id);
      const [org] = await createOrganizations(client, 1);
      const save = (key: string, name: string) =>
        client.query(`select app_public.save_organization_look($1, $2, $3)`, [
          org.id,
          key,
          { name, plugins: {} },
        ]);

      await save("confidence-a", "Stage");
      await save("confidence-a", "Back stage");
      await client.query(
        `select app_public.delete_organization_look($1, 'confidence-a')`,
        [org.id],
      );
      await save("confidence-a", "Too late");
      await save("overlay-a", "Lower third");
      const { rows } = await client.query(
        `select key, look->>'name' as name, deleted_at is not null as deleted
         from app_public.organization_looks order by key`,
      );
      expect(rows).toEqual([
        { key: "confidence-a", name: "Back stage", deleted: true },
        { key: "overlay-a", name: "Lower third", deleted: false },
      ]);

      await becomeUser(client, outsider.id);
      await client.query("savepoint outsider");
      await expect(save("overlay-b", "Mine")).rejects.toThrow(/Only members/);
      await client.query("rollback to savepoint outsider");
    }));
});
