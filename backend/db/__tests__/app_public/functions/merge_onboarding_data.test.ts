import { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { becomeRoot, becomeUser, createUsers, withRootDb } from "../../helpers";

const merge = (client: PoolClient, patch: unknown) =>
  client.query(`select * from app_public.merge_onboarding_data($1)`, [
    JSON.stringify(patch),
  ]);

const onboardingData = async (client: PoolClient, userId: string) => {
  await becomeRoot(client);
  const { rows } = await client.query(
    `select onboarding_data from app_public.users where id = $1`,
    [userId],
  );
  return rows[0].onboarding_data;
};

describe("merge_onboarding_data", () => {
  it("keeps keys saved by earlier calls", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      await merge(client, { completedAt: "a", currentTools: ["OpenLP"] });
      await merge(client, { welcomeSeenAt: "b", currentTools: ["FreeShow"] });

      expect(await onboardingData(client, user.id)).toEqual({
        completedAt: "a",
        welcomeSeenAt: "b",
        currentTools: ["FreeShow"],
      });
    }));

  it("refuses anything but an object", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      await merge(client, { completedAt: "a" });
      await client.query("savepoint before_bad_patch");
      await expect(merge(client, ["oops"])).rejects.toMatchObject({
        code: "22023",
      });
      await client.query("rollback to savepoint before_bad_patch");

      expect(await onboardingData(client, user.id)).toEqual({
        completedAt: "a",
      });
    }));

  it("only changes the current user", () =>
    withRootDb(async (client) => {
      const [user, other] = await createUsers(client, 2);
      await becomeUser(client, user.id);
      await merge(client, { completedAt: "a" });

      expect(await onboardingData(client, other.id)).toEqual({});
    }));
});
