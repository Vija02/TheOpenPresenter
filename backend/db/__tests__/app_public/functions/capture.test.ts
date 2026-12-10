import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../../../__tests__/helpers";

/** Recording by hand: start_capture, stop_capture, extend_capture, plan_capture */

const ORG_PREFIX = "testcapture";

let pool: Pool;
let orgId: string;
let projectId: string;
let memberSession: string;
let otherSession: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

/** Runs as the session's user, in its own transaction so `now()` moves on */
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
    [`testuser_capture${letter}`, `capture${letter}@b.c`, `User ${letter}`],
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
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name, experimental_features_enabled)
     values ($1, 'Capture', true) returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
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
    `delete from app_public.users where username like 'testuser_capture%'`,
  );
});

const takes = () =>
  query(
    `select * from app_public.capture_takes where project_id = $1
      order by created_at`,
    [projectId],
  );

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

const plan = (
  args: { startsAt?: string; stopsAt?: string; off?: boolean } = {},
) =>
  member(`select app_public.plan_capture($1, $2, $3, $4)`, [
    projectId,
    args.startsAt ?? null,
    args.stopsAt ?? null,
    args.off ?? false,
  ]);

describe("recording by hand", () => {
  it("keeps one recording going per project and stops it", async () => {
    const [first] = await member(`select * from app_public.start_capture($1)`, [
      projectId,
    ]);
    const [second] = await member(
      `select * from app_public.start_capture($1)`,
      [projectId],
    );
    expect(second.id).toBe(first.id);

    await member(`select app_public.stop_capture($1)`, [first.id]);
    const [take] = await takes();
    expect(take.stopped_at).not.toBeNull();
  });

  it("changes when a recording stops", async () => {
    const stopsAt = inMinutes(30);
    const [take] = await query(
      `insert into app_public.capture_takes (organization_id, project_id, stops_at)
       values ($1, $2, $3) returning id`,
      [orgId, projectId, stopsAt],
    );
    const extend = (minutes: number | null) =>
      member(`select app_public.extend_capture($1, $2)`, [take.id, minutes]);

    await extend(15);
    await expect(extend(0)).rejects.toMatchObject({ code: "CHECK" });
    await expect(extend(999)).rejects.toMatchObject({ code: "CHECK" });
    let [row] = await takes();
    expect(row.stops_at).toEqual(new Date(Date.parse(stopsAt) + 15 * 60_000));

    await extend(null);
    [row] = await takes();
    expect(row.stops_at).toBeNull();
  });

  it("only lets members of an organization with experiments on in", async () => {
    await expect(
      as(otherSession, `select app_public.start_capture($1)`, [projectId]),
    ).rejects.toMatchObject({ code: "NTFND" });

    await query(
      `update app_public.organizations set experimental_features_enabled = false
        where id = $1`,
      [orgId],
    );
    await expect(
      member(`select app_public.start_capture($1)`, [projectId]),
    ).rejects.toMatchObject({ code: "NTFND" });
  });

  it("doesn't let others stop or change a recording", async () => {
    const [take] = await member(`select * from app_public.start_capture($1)`, [
      projectId,
    ]);
    await expect(
      as(otherSession, `select app_public.stop_capture($1)`, [take.id]),
    ).rejects.toMatchObject({ code: "NTFND" });
    await expect(
      as(otherSession, `select app_public.extend_capture($1, 15)`, [take.id]),
    ).rejects.toMatchObject({ code: "NTFND" });
    expect((await takes())[0].stopped_at).toBeNull();
  });
});

describe("planning", () => {
  it("plans by hand, and moves the plan", async () => {
    await expect(
      plan({ startsAt: inMinutes(60), stopsAt: inMinutes(30) }),
    ).rejects.toMatchObject({ code: "CHECK" });
    await expect(plan({ startsAt: inMinutes(60) })).rejects.toMatchObject({
      code: "CHECK",
    });
    await plan({ startsAt: inMinutes(60), stopsAt: inMinutes(120) });
    const later = inMinutes(90);
    await plan({ startsAt: later, stopsAt: inMinutes(150) });
    const all = await takes();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      is_planned: true,
      cancelled_at: null,
      started_at: new Date(later),
    });
  });

  it("marks it not to record, and goes back to the category", async () => {
    await plan({ startsAt: inMinutes(60), stopsAt: inMinutes(120) });
    await plan({ off: true });
    const all = await takes();
    expect(all).toHaveLength(1);
    expect(all[0].is_planned).toBe(true);
    expect(all[0].cancelled_at).not.toBeNull();

    await plan();
    expect(await takes()).toHaveLength(0);
  });

  it("keeps a recording that already happened", async () => {
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stops_at, is_planned)
       values ($1, $2, now() - interval '2 hours', now() - interval '1 hour', true)`,
      [orgId, projectId],
    );
    await plan();
    const all = await takes();
    expect(all).toHaveLength(1);
    expect(all[0].is_planned).toBe(false);
  });

  it("can't change while it's recording", async () => {
    await query(
      `insert into app_public.capture_takes (organization_id, project_id, stops_at)
       values ($1, $2, $3)`,
      [orgId, projectId, inMinutes(30)],
    );
    await expect(plan({ off: true })).rejects.toMatchObject({ code: "DUPOF" });
    await expect(
      plan({ startsAt: inMinutes(60), stopsAt: inMinutes(120) }),
    ).rejects.toMatchObject({ code: "DUPOF" });
  });
});
