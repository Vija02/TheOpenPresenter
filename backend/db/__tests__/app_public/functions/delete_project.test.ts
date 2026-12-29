import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../../../__tests__/helpers";

/** Deleting a project hides it, so its recording still plays */

const ORG_PREFIX = "testdelproj";

let pool: Pool;
let orgId: string;
let projectId: string;
let memberSession: string;
let otherSession: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const as = async (session: string, text: string, params: unknown[] = []) => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `select set_config('role', $1, true),
              set_config('jwt.claims.session_id', $2, true)`,
      [process.env.DATABASE_VISITOR, session],
    );
    const { rows } = await client.query(text, params);
    await client.query("commit");
    return rows;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
};

const member = (text: string, params: unknown[] = []) =>
  as(memberSession, text, params);

const userWithSession = async (letter: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [`testuser_delproj${letter}`, `delproj${letter}@b.c`, `User ${letter}`],
  );
  const [session] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [user.id],
  );
  return { userId: user.id as string, sessionId: session.uuid as string };
};

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

const addTake = (
  startsInMinutes: number,
  extra: { cancelled?: boolean; stopsInMinutes?: number } = {},
) =>
  query(
    `insert into app_public.capture_takes
       (organization_id, project_id, started_at, stops_at, cancelled_at, is_planned)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [
      orgId,
      projectId,
      inMinutes(startsInMinutes),
      extra.stopsInMinutes === undefined
        ? null
        : inMinutes(extra.stopsInMinutes),
      extra.cancelled ? new Date().toISOString() : null,
      startsInMinutes > 0,
    ],
  );

const deleteProject = () =>
  member(`select app_public.delete_project($1)`, [projectId]);

const projectRow = async () =>
  (
    await query(`select * from app_public.projects where id = $1`, [projectId])
  )[0];

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name, experimental_features_enabled)
     values ($1, 'Delete', true) returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday', 'Sunday') returning id`,
    [orgId],
  );
  const a = await userWithSession("a");
  await query(
    `insert into app_public.organization_memberships (organization_id, user_id)
     values ($1, $2)`,
    [orgId, a.userId],
  );
  memberSession = a.sessionId;
  otherSession = (await userWithSession("b")).sessionId;
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `delete from app_public.users where username like 'testuser_delproj%'`,
  );
});

describe("deleting", () => {
  it("hides the project and keeps its recording", async () => {
    await addTake(-60, { stopsInMinutes: -10 });
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, "update")
       values ($1, now(), 'server', '\\x00')`,
      [projectId],
    );

    await deleteProject();

    const row = await projectRow();
    expect(row.deleted_at).not.toBeNull();
    expect(row.slug).toMatch(/^sunday-deleted-[0-9a-f]{8}$/);
    const [{ count: takes }] = await query(
      `select count(*)::int from app_public.capture_takes where project_id = $1`,
      [projectId],
    );
    expect(takes).toBe(1);
    const [{ count: updates }] = await query(
      `select count(*)::int from app_private.project_document_updates where project_id = $1`,
      [projectId],
    );
    expect(updates).toBe(1);
  });

  it("hides it without a recording too", async () => {
    await deleteProject();
    expect((await projectRow()).deleted_at).not.toBeNull();
  });

  it("really deletes a temporary demo project", async () => {
    await query(
      `update app_public.projects set is_temporary = true where id = $1`,
      [projectId],
    );
    await query(`delete from app_public.projects where id = $1`, [projectId]);
    expect(await projectRow()).toBeUndefined();
  });

  it("hides it from members", async () => {
    await deleteProject();

    expect(
      await member(`select id from app_public.projects where id = $1`, [
        projectId,
      ]),
    ).toEqual([]);
    const [{ ok }] = await member(
      `select app_public.current_user_can_access_project($1) as ok`,
      [projectId],
    );
    expect(ok).toBe(false);
    await expect(
      member(`select app_public.start_capture($1)`, [projectId]),
    ).rejects.toThrow(/Project not found/);
    await expect(deleteProject()).rejects.toThrow(/Project not found/);
  });

  it("frees the name for a new project", async () => {
    await deleteProject();
    const [project] = await member(
      `insert into app_public.projects (organization_id, slug, name)
       values ($1, 'sunday', 'Sunday') returning id`,
      [orgId],
    );
    expect(project.id).not.toBe(projectId);
  });

  it("stops a recording going on, and drops planned ones", async () => {
    const [running] = await addTake(-5);
    await addTake(60, { stopsInMinutes: 90 });

    await deleteProject();

    const rows = await query(
      `select id, stopped_at from app_public.capture_takes where project_id = $1`,
      [projectId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(running.id);
    expect(rows[0].stopped_at).not.toBeNull();
  });

  it("clears it as a category template", async () => {
    const [category] = await query(
      `insert into app_public.categories (organization_id, name, template_project_id)
       values ($1, 'Services', $2) returning id`,
      [orgId, projectId],
    );
    await deleteProject();
    const [row] = await query(
      `select template_project_id from app_public.categories where id = $1`,
      [category.id],
    );
    expect(row.template_project_id).toBeNull();
  });

  it("stays hidden when deleted again, until purged", async () => {
    await deleteProject();

    await query(`delete from app_public.projects where id = $1`, [projectId]);
    expect(await projectRow()).toBeDefined();

    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local app.purge_projects = 'on'");
      await client.query(`delete from app_public.projects where id = $1`, [
        projectId,
      ]);
      await client.query("commit");
    } finally {
      client.release();
    }
    expect(await projectRow()).toBeUndefined();
  });

  it("goes with its organization", async () => {
    await deleteProject();
    await query(`delete from app_public.organizations where id = $1`, [orgId]);
    expect(await projectRow()).toBeUndefined();
  });

  it("can be restored by a member, for sync", async () => {
    await deleteProject();

    expect(
      await as(
        otherSession,
        `select app_hidden.restore_project($1, $2) as ok`,
        [projectId, orgId],
      ),
    ).toEqual([{ ok: null }]);
    expect((await projectRow()).deleted_at).not.toBeNull();

    const [{ ok }] = await member(
      `select app_hidden.restore_project($1, $2) as ok`,
      [projectId, orgId],
    );
    expect(ok).toBe(true);
    expect((await projectRow()).deleted_at).toBeNull();
  });
});

it("can't be deleted by someone who can only see it", async () => {
  await query(`update app_public.projects set is_public = true where id = $1`, [
    projectId,
  ]);
  await expect(
    as(otherSession, `select app_public.delete_project($1)`, [projectId]),
  ).rejects.toThrow(/can't delete/);
  expect(await projectRow()).toBeDefined();
});

describe("once hidden", () => {
  beforeEach(async () => {
    await deleteProject();
  });

  it("can't be duplicated or used as a template", async () => {
    await query(
      `update app_public.projects set document = '\\x01' where id = $1`,
      [projectId],
    );
    await expect(
      member(`select app_public.duplicate_project($1)`, [projectId]),
    ).rejects.toThrow(/Project not found/);
    const [copy] = await member(
      `select * from app_public.create_full_project($1, 'New', 'new', '{}', template_project_id := $2)`,
      [orgId, projectId],
    );
    expect(copy.document).toBeNull();
  });

  it("can't be made a category's template", async () => {
    await expect(
      member(
        `insert into app_public.categories (organization_id, name, template_project_id)
         values ($1, 'Services', $2)`,
        [orgId, projectId],
      ),
    ).rejects.toThrow(/was deleted/);
  });

  it("still takes its recording's rows, as sync writes them", async () => {
    const [take] = await member(
      `insert into app_public.capture_takes (organization_id, project_id, started_at)
       values ($1, $2, now() - interval '2 hours') returning id`,
      [orgId, projectId],
    );
    expect(take.id).toBeDefined();
  });
});

it("can't be deleted by someone outside the organization", async () => {
  await expect(
    as(otherSession, `select app_public.delete_project($1)`, [projectId]),
  ).rejects.toThrow(/Project not found/);
  expect(await projectRow()).toBeDefined();
});
