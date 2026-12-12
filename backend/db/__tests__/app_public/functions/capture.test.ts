import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../../../__tests__/helpers";

/** Recording by hand: starting, stopping, changing when it stops, and scheduling */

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

const schedule = (startsAt: string | null, stopsAt: string | null) =>
  member(`select * from app_public.schedule_capture($1, $2, $3)`, [
    projectId,
    startsAt,
    stopsAt,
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
    const [take] = await query(
      `insert into app_public.capture_takes (organization_id, project_id, stops_at)
       values ($1, $2, $3) returning id`,
      [orgId, projectId, inMinutes(30)],
    );
    const setStop = (at: string | null) =>
      member(`select app_public.set_capture_stop($1, $2)`, [take.id, at]);

    const later = inMinutes(45);
    await setStop(later);
    let [row] = await takes();
    expect(row.stops_at).toEqual(new Date(later));
    const sooner = inMinutes(10);
    await setStop(sooner);
    [row] = await takes();
    expect(row.stops_at).toEqual(new Date(sooner));

    await expect(setStop(inMinutes(-5))).rejects.toMatchObject({
      code: "CHECK",
    });
    await expect(setStop(inMinutes(25 * 60))).rejects.toMatchObject({
      code: "CHECK",
    });

    await setStop(null);
    [row] = await takes();
    expect(row.stops_at).toBeNull();
  });

  it("doesn't run into a recording scheduled after it", async () => {
    const [next] = await schedule(inMinutes(60), inMinutes(120));
    // Record hands over to it
    const [started] = await member(
      `select * from app_public.start_capture($1)`,
      [projectId],
    );
    expect(new Date(started.stops_at)).toEqual(new Date(next.started_at));

    const setStop = (at: string | null) =>
      member(`select app_public.set_capture_stop($1, $2)`, [started.id, at]);
    await expect(setStop(inMinutes(90))).rejects.toMatchObject({
      message: "That overlaps another recording",
    });
    await expect(setStop(null)).rejects.toMatchObject({ code: "CHECK" });
    await setStop(inMinutes(45));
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
      as(otherSession, `select app_public.set_capture_stop($1, null)`, [
        take.id,
      ]),
    ).rejects.toMatchObject({ code: "NTFND" });
    expect((await takes())[0].stopped_at).toBeNull();
  });
});

describe("scheduling", () => {
  it("schedules several, and won't let them overlap", async () => {
    await expect(schedule(inMinutes(60), inMinutes(30))).rejects.toMatchObject({
      code: "CHECK",
    });
    await expect(schedule(inMinutes(60), null)).rejects.toMatchObject({
      code: "CHECK",
    });
    await schedule(inMinutes(60), inMinutes(120));
    await schedule(inMinutes(180), inMinutes(240));
    await expect(schedule(inMinutes(90), inMinutes(200))).rejects.toMatchObject(
      { code: "CHECK" },
    );
    const all = await takes();
    expect(all).toHaveLength(2);
    expect(all.every((t) => t.is_planned && !t.cancelled_at)).toBe(true);
  });

  it("won't start in the past or run over 12 hours", async () => {
    await expect(schedule(inMinutes(-60), inMinutes(60))).rejects.toMatchObject(
      { message: "Choose a start that hasn't passed" },
    );
    await expect(
      schedule(inMinutes(60), inMinutes(60 + 13 * 60)),
    ).rejects.toMatchObject({ message: "A recording can be up to 12 hours" });
  });

  it("moves and removes one that hasn't started", async () => {
    const [take] = await schedule(inMinutes(60), inMinutes(120));
    const later = inMinutes(90);
    await member(`select app_public.reschedule_capture($1, $2, $3)`, [
      take.id,
      later,
      inMinutes(150),
    ]);
    expect((await takes())[0].started_at).toEqual(new Date(later));

    await member(`select app_public.unschedule_capture($1)`, [take.id]);
    expect(await takes()).toHaveLength(0);
  });

  it("can't move or remove one that's recording", async () => {
    const [take] = await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, stops_at, is_planned)
       values ($1, $2, $3, true) returning id`,
      [orgId, projectId, inMinutes(30)],
    );
    await expect(
      member(`select app_public.unschedule_capture($1)`, [take.id]),
    ).rejects.toMatchObject({ code: "CHECK" });
    await expect(
      member(`select app_public.reschedule_capture($1, $2, $3)`, [
        take.id,
        inMinutes(60),
        inMinutes(120),
      ]),
    ).rejects.toMatchObject({ code: "CHECK" });

    // Once it's over, it says so rather than to press Stop
    await query(
      `update app_public.capture_takes set stopped_at = now() where id = $1`,
      [take.id],
    );
    await expect(
      member(`select app_public.unschedule_capture($1)`, [take.id]),
    ).rejects.toMatchObject({
      message: "That recording isn't scheduled any more",
    });
  });

  it("skips the category's recording, and lets it again", async () => {
    const skip = (value: boolean) =>
      member(`select app_public.skip_auto_capture($1, $2)`, [projectId, value]);
    await schedule(inMinutes(60), inMinutes(120));
    await skip(true);
    await skip(true);
    let all = await takes();
    // Scheduled ones are kept
    expect(all).toHaveLength(2);
    expect(all.filter((t) => t.cancelled_at)).toHaveLength(1);

    await skip(false);
    all = await takes();
    expect(all).toHaveLength(1);
    expect(all[0].cancelled_at).toBeNull();
  });

  it("doesn't let others schedule", async () => {
    await expect(
      as(otherSession, `select app_public.schedule_capture($1, $2, $3)`, [
        projectId,
        inMinutes(60),
        inMinutes(120),
      ]),
    ).rejects.toMatchObject({ code: "NTFND" });
  });
});
