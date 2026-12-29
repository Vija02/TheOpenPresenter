import express from "express";
import { AddressInfo } from "net";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

/** The replay page's project, which a member still finds once it's deleted */

const ORG_PREFIX = "testrecordedproject";

let pool: Pool;
let baseUrl: string;
let server: ReturnType<express.Express["listen"]>;
let orgSlug: string;
let projectId: string;
let memberSession: string;
let otherSession: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const userWithSession = async (letter: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [`testuser_recproj${letter}`, `recproj${letter}@b.c`, `User ${letter}`],
  );
  const [session] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [user.id],
  );
  return { userId: user.id as string, sessionId: session.uuid as string };
};

const get = (sessionId: string, projectSlug?: string) => {
  const params = new URLSearchParams({ organizationSlug: orgSlug });
  if (projectSlug !== undefined) params.set("projectSlug", projectSlug);
  return fetch(`${baseUrl}/projectRecording/project?${params}`, {
    headers: { "x-test-session": sessionId },
  });
};

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  const { default: installProjectRecording } = await import(
    "../src/middleware/installProjectRecording"
  );
  const app = express();
  app.set("rootPgPool", pool);
  app.set("authPgPool", pool);
  app.use((req, _res, next) => {
    const sessionId = req.header("x-test-session");
    if (sessionId) (req as any).user = { session_id: sessionId };
    next();
  });
  installProjectRecording(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  orgSlug = `${ORG_PREFIX}-${Date.now()}`;
  const [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Recorded') returning id`,
    [orgSlug],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name, target_date)
     values ($1, 'sunday', 'Sunday', '2026-12-27') returning id`,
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
    `delete from app_public.users where username like 'testuser_recproj%'`,
  );
});

describe("the replay page's project", () => {
  it("is found for members", async () => {
    const res = await get(memberSession, "sunday");
    expect(res.status).toBe(200);
    const { project } = await res.json();
    expect(project).toMatchObject({
      id: projectId,
      name: "Sunday",
      isPublic: false,
    });
    expect(new Date(project.targetDate).toISOString()).toBe(
      "2026-12-27T00:00:00.000Z",
    );
  });

  it("is still found once deleted", async () => {
    await query(`delete from app_public.projects where id = $1`, [projectId]);
    const [{ slug }] = await query(
      `select slug from app_public.projects where id = $1`,
      [projectId],
    );
    const res = await get(memberSession, slug);
    expect(res.status).toBe(200);
    expect((await res.json()).project.id).toBe(projectId);
  });

  it("isn't found outside the organization", async () => {
    expect((await get(otherSession, "sunday")).status).toBe(404);
  });

  it("needs a project", async () => {
    expect((await get(memberSession)).status).toBe(400);
  });
});
