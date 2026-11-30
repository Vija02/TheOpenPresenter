import { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import {
  becomeRoot,
  becomeUser,
  createOrganizations,
  createUsers,
  getJobs,
  withRootDb,
} from "../../helpers";

const practiceOrgs = async (client: PoolClient, userId: string) => {
  await becomeRoot(client);
  const { rows } = await client.query(
    `select o.* from app_public.organizations o
      join app_public.organization_memberships m on m.organization_id = o.id
      where m.user_id = $1 and o.is_practice`,
    [userId],
  );
  return rows;
};

describe("practice spaces", () => {
  it("makes one private church space, owned by the user, with no categories", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [org],
      } = await client.query(
        `select * from app_public.ensure_practice_organization()`,
      );

      expect(org).toMatchObject({
        is_practice: true,
        is_public: false,
        organization_type: "church",
        name: "Practice space",
      });
      await becomeRoot(client);
      const {
        rows: [membership],
      } = await client.query(
        `select * from app_public.organization_memberships where organization_id = $1 and user_id = $2`,
        [org.id, user.id],
      );
      expect(membership.is_owner).toBe(true);
      const { rows: categories } = await client.query(
        `select * from app_public.categories where organization_id = $1`,
        [org.id],
      );
      expect(categories).toHaveLength(0);
    }));

  it("reuses the one they have", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [first],
      } = await client.query(
        `select * from app_public.ensure_practice_organization()`,
      );
      const {
        rows: [second],
      } = await client.query(
        `select * from app_public.ensure_practice_organization()`,
      );
      expect(second.id).toEqual(first.id);
      expect(await practiceOrgs(client, user.id)).toHaveLength(1);
    }));

  it("isn't made by creating an organization", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const [org] = await createOrganizations(client, 1);
      expect(org.is_practice).toBe(false);
      expect(await practiceOrgs(client, user.id)).toHaveLength(0);
    }));

  it("can't be switched by the user", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const [org] = await createOrganizations(client, 1);
      await expect(
        client.query(
          `update app_public.organizations set is_practice = true where id = $1`,
          [org.id],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }));

  it("is made when accepting an invitation", () =>
    withRootDb(async (client) => {
      const [owner, invitee] = await createUsers(client, 2, true);
      await becomeUser(client, owner);
      const [org] = await createOrganizations(client, 1);
      await client.query(`select app_public.invite_to_organization($1, $2)`, [
        org.id,
        invitee.username,
      ]);
      await becomeRoot(client);
      const {
        rows: [invitation],
      } = await client.query(
        `select id from app_public.organization_invitations where organization_id = $1`,
        [org.id],
      );

      await becomeUser(client, invitee);
      await client.query(
        `select app_public.accept_invitation_to_organization($1)`,
        [invitation.id],
      );

      expect(await practiceOrgs(client, invitee.id)).toHaveLength(1);
      expect(await practiceOrgs(client, owner.id)).toHaveLength(0);
    }));

  it("is made for the requester when their join request is accepted", () =>
    withRootDb(async (client) => {
      const [owner, requester] = await createUsers(client, 2, true);
      await becomeUser(client, owner);
      const [org] = await createOrganizations(client, 1);
      await becomeUser(client, requester);
      await client.query(`select app_public.request_join_to_organization($1)`, [
        org.id,
      ]);
      await becomeRoot(client);
      const {
        rows: [request],
      } = await client.query(
        `select id from app_public.organization_join_requests where organization_id = $1`,
        [org.id],
      );

      await becomeUser(client, owner);
      await client.query(
        `select app_public.accept_join_request_to_organization($1)`,
        [request.id],
      );

      expect(await practiceOrgs(client, requester.id)).toHaveLength(1);
      expect(await practiceOrgs(client, owner.id)).toHaveLength(0);
    }));

  it("is deleted with the account, and doesn't block it", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const {
        rows: [org],
      } = await client.query(
        `select * from app_public.ensure_practice_organization()`,
      );
      await client.query("select app_public.request_account_deletion()");
      const jobs = await getJobs(client, "user__send_delete_account_email");
      await client.query("select app_public.confirm_account_deletion($1)", [
        jobs[0].payload.token,
      ]);

      await becomeRoot(client);
      const { rows } = await client.query(
        `select id from app_public.organizations where id = $1`,
        [org.id],
      );
      expect(rows).toHaveLength(0);
    }));
});
