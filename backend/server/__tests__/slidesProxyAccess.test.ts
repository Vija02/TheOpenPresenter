import { createPluginDb } from "@repo/base-plugin/server";
import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { canViewProject } from "../../../plugins/slides/src/importers/googleSlides/proxyAccess";
import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

const ORG_PREFIX = "testslidesproxy";

let pool: Pool;
let projectId: string;
let memberSession: string;
let otherSession: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const api = () =>
  ({
    getPluginDb: (name: string, auth: any) => createPluginDb(pool, name, auth),
  }) as any;

const userWithSession = async (letter: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [`testuser_proxy${letter}`, `proxy${letter}@b.c`, `User ${letter}`],
  );
  const [session] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [user.id],
  );
  return { userId: user.id as string, sessionId: session.uuid as string };
};

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  const [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Proxy') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  );
  const member = await userWithSession("a");
  await query(
    `insert into app_public.organization_memberships (organization_id, user_id)
     values ($1, $2)`,
    [orgId, member.userId],
  );
  memberSession = member.sessionId;
  otherSession = (await userWithSession("b")).sessionId;
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `delete from app_public.users where username like 'testuser_proxy%'`,
  );
});

describe("canViewProject", () => {
  it("lets members of the project's organization in", async () => {
    const req = { user: { session_id: memberSession } };
    expect(await canViewProject(api(), req, projectId)).toBe(true);
  });

  it("keeps out other users and anonymous requests", async () => {
    expect(
      await canViewProject(
        api(),
        { user: { session_id: otherSession } },
        projectId,
      ),
    ).toBe(false);
    expect(await canViewProject(api(), {}, projectId)).toBe(false);
  });

  it("lets admins in", async () => {
    await query(
      `update app_public.users set is_admin = true
        where username = 'testuser_proxyb'`,
    );
    const req = { user: { session_id: otherSession } };
    expect(await canViewProject(api(), req, projectId)).toBe(true);
  });

  it("lets anyone see a public project, like the document websocket", async () => {
    await query(
      `update app_public.projects set is_public = true where id = $1`,
      [projectId],
    );
    expect(await canViewProject(api(), {}, projectId)).toBe(true);
  });
});
