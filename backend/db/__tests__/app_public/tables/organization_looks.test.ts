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
});
