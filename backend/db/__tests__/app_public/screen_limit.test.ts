import { PoolClient } from "pg";
import { describe, expect, test } from "vitest";

import {
  becomeRoot,
  becomeUser,
  createOrganizations,
  createUsers,
  withRootDb,
} from "../helpers";

/** Free organizations can make up to 3 virtual screens where billing is on. */

const withOrg = <T>(
  fn: (
    client: PoolClient,
    orgId: string,
    asUser: () => Promise<void>,
  ) => Promise<T>,
  { billing = true } = {},
) =>
  withRootDb(async (client) => {
    const [user] = await createUsers(client, 1);
    await becomeUser(client, user.id);
    const [org] = await createOrganizations(client, 1);
    const asUser = async () => {
      await becomeUser(client, user.id);
      if (billing)
        await client.query(
          "select set_config('app.billing_enabled', 'on', true)",
        );
    };
    await asUser();
    await fn(client, org.id, asUser);
  });

const insertScreen = (client: PoolClient, orgId: string, slug: string) =>
  client.query(
    `insert into app_public.screens (organization_id, name, slug)
     values ($1, $2::text, $2::text) returning id`,
    [orgId, slug],
  );

const screenLimit = async (client: PoolClient, orgId: string) => {
  const {
    rows: [row],
  } = await client.query(
    "select app_public.organizations_screen_limit(o) as limit from app_public.organizations o where id = $1",
    [orgId],
  );
  return row.limit as number | null;
};

describe("virtual screen limit", () => {
  test("blocks the 4th screen on the Free plan", () =>
    withOrg(async (client, orgId) => {
      expect(await screenLimit(client, orgId)).toBe(3);
      for (const slug of ["a", "b", "c"])
        await insertScreen(client, orgId, slug);
      await expect(insertScreen(client, orgId, "d")).rejects.toMatchObject({
        code: "LIMIT",
      });
    }));

  test("keeps screens made before the limit, but blocks new ones", () =>
    withOrg(async (client, orgId, asUser) => {
      // As if made before the limit existed
      await becomeRoot(client);
      await client.query("select set_config('app.billing_enabled', '', true)");
      for (const slug of ["a", "b", "c", "d", "e"])
        await insertScreen(client, orgId, slug);
      await asUser();
      const { rows } = await client.query(
        "select count(*)::int as n from app_public.screens where organization_id = $1",
        [orgId],
      );
      expect(rows[0].n).toBe(5);
      await expect(insertScreen(client, orgId, "f")).rejects.toMatchObject({
        code: "LIMIT",
      });
    }));

  test("allows a screen again once one is deleted", () =>
    withOrg(async (client, orgId) => {
      for (const slug of ["a", "b", "c"])
        await insertScreen(client, orgId, slug);
      await client.query(
        "delete from app_public.screens where organization_id = $1 and slug = 'a'",
        [orgId],
      );
      await insertScreen(client, orgId, "d");
    }));

  test("has no limit with a subscription", () =>
    withOrg(async (client, orgId, asUser) => {
      await becomeRoot(client);
      await client.query(
        "insert into app_private.organization_billing (organization_id, plan) values ($1, 'business')",
        [orgId],
      );
      await asUser();
      expect(await screenLimit(client, orgId)).toBeNull();
      for (const slug of ["a", "b", "c", "d"])
        await insertScreen(client, orgId, slug);
    }));

  test("has no limit with Lifetime", () =>
    withOrg(async (client, orgId, asUser) => {
      await becomeRoot(client);
      await client.query(
        "insert into app_private.organization_billing (organization_id, lifetime_room_count) values ($1, 1)",
        [orgId],
      );
      await asUser();
      for (const slug of ["a", "b", "c", "d"])
        await insertScreen(client, orgId, slug);
    }));

  test("has no limit when sponsored", () =>
    withOrg(async (client, orgId, asUser) => {
      await becomeRoot(client);
      await client.query(
        "insert into app_private.organization_sponsorships (organization_id, review_at) values ($1, now() + interval '1 year')",
        [orgId],
      );
      await asUser();
      for (const slug of ["a", "b", "c", "d"])
        await insertScreen(client, orgId, slug);
    }));

  test("has no limit where billing is off (self-hosted)", () =>
    withOrg(
      async (client, orgId) => {
        expect(await screenLimit(client, orgId)).toBeNull();
        for (const slug of ["a", "b", "c", "d"])
          await insertScreen(client, orgId, slug);
      },
      { billing: false },
    ));

  describe("on a local install (Studio)", () => {
    const link = (
      client: PoolClient,
      orgId: string,
      plan: string | null,
      targetSlug: string | null = "church",
    ) =>
      client.query(
        `insert into app_public.cloud_connections
           (organization_id, host, session_cookie, session_cookie_expiry,
            target_organization_slug, cloud_plan)
         values ($1, 'https://cloud.example/', 's', now() + interval '1 day', $2, $3)
         returning id`,
        [orgId, targetSlug, plan],
      );

    test("follows the linked cloud organization's limit", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          await link(client, orgId, "free");
          await asUser();
          expect(await screenLimit(client, orgId)).toBe(3);
          for (const slug of ["a", "b", "c"])
            await insertScreen(client, orgId, slug);
          await expect(insertScreen(client, orgId, "d")).rejects.toMatchObject({
            code: "LIMIT",
          });
        },
        { billing: false },
      ));

    test("has no limit when the cloud organization is on a paid plan", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          await link(client, orgId, "business");
          await asUser();
          for (const slug of ["a", "b", "c", "d"])
            await insertScreen(client, orgId, slug);
        },
        { billing: false },
      ));

    test("flags screens the cloud refused for its limit", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          const {
            rows: [conn],
          } = await link(client, orgId, "business");
          await insertScreen(client, orgId, "a");
          await insertScreen(client, orgId, "b");
          await client.query(
            `insert into app_private.cloud_sync_rejections
               (cloud_connection_id, entity, row_key, code, reason)
             values ($1, 'app_public.screens', '{"slug": "a"}', 'LIMIT', 'full'),
                    ($1, 'app_public.screens', '{"slug": "b"}', null, 'changed on the cloud')`,
            [conn.id],
          );
          await asUser();
          const { rows } = await client.query(
            `select slug::text, app_public.screens_over_cloud_limit(s) as over
             from app_public.screens s where organization_id = $1 order by slug`,
            [orgId],
          );
          expect(rows).toEqual([
            { slug: "a", over: true },
            { slug: "b", over: false },
          ]);
        },
        { billing: false },
      ));

    test("has no limit before the cloud first answers", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          await link(client, orgId, null);
          await asUser();
          for (const slug of ["a", "b", "c", "d"])
            await insertScreen(client, orgId, slug);
        },
        { billing: false },
      ));

    test("has no limit until an organization is picked on the cloud", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          await link(client, orgId, "free", null);
          await asUser();
          expect(await screenLimit(client, orgId)).toBeNull();
        },
        { billing: false },
      ));

    test("still pulls screens the cloud already has", () =>
      withOrg(
        async (client, orgId) => {
          await becomeRoot(client);
          await link(client, orgId, "free");
          await client.query("select set_config('app.cloud_sync', 'on', true)");
          for (const slug of ["a", "b", "c", "d", "e"])
            await insertScreen(client, orgId, slug);
        },
        { billing: false },
      ));

    test("links upgrades to the cloud's billing page", () =>
      withOrg(
        async (client, orgId, asUser) => {
          await becomeRoot(client);
          await link(client, orgId, "free");
          await asUser();
          const { rows } = await client.query(
            "select app_public.organizations_billing_url(o) as url from app_public.organizations o where id = $1",
            [orgId],
          );
          expect(rows[0].url).toBe("https://cloud.example/o/church/billing");
        },
        { billing: false },
      ));
  });

  test("reads the plan on the cloud", () =>
    withOrg(async (client, orgId, asUser) => {
      const plan = async () =>
        (
          await client.query(
            "select app_public.organizations_plan(o) as plan from app_public.organizations o where id = $1",
            [orgId],
          )
        ).rows[0].plan;
      expect(await plan()).toBe("free");
      await becomeRoot(client);
      await client.query(
        "insert into app_private.organization_billing (organization_id, plan) values ($1, 'business')",
        [orgId],
      );
      await asUser();
      expect(await plan()).toBe("business");
    }));

  test("is hidden from non-members", () =>
    withOrg(async (client, orgId) => {
      await becomeRoot(client);
      const [stranger] = await createUsers(client, 1);
      await becomeUser(client, stranger.id);
      await client.query(
        "select set_config('app.billing_enabled', 'on', true)",
      );
      const { rows } = await client.query(
        `select app_public.organizations_screen_limit(o) as limit,
           app_public.organizations_plan(o) as plan
         from app_public.organizations o where id = $1`,
        [orgId],
      );
      // Not visible at all, or visible without them
      expect(rows[0]?.limit ?? null).toBeNull();
      expect(rows[0]?.plan ?? null).toBeNull();
    }));

  test("on the cloud, a screen pushed from Studio is still blocked", () =>
    withOrg(async (client, orgId) => {
      for (const slug of ["a", "b", "c"])
        await insertScreen(client, orgId, slug);
      await client.query("select set_config('app.cloud_sync', 'on', true)");
      await expect(insertScreen(client, orgId, "d")).rejects.toMatchObject({
        code: "LIMIT",
      });
    }));
});
