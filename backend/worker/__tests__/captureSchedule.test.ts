import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import task from "../src/tasks/capture_takes__schedule";

const ORG_PREFIX = "testcaptureschedule";
const MINUTE = 60_000;

let pool: Pool;
let orgId: string;
let categoryId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const run = () =>
  (task as any)(
    {},
    {
      withPgClient: async (callback: any) => {
        const client = await pool.connect();
        try {
          return await callback(client);
        } finally {
          client.release();
        }
      },
      logger: { info: () => {} },
    },
  );

// The database works from the real clock, so times are around now
const minutesFromNow = (minutes: number) => {
  const at = new Date(Date.now() + minutes * MINUTE);
  at.setUTCSeconds(0, 0);
  return at;
};

const dateAndTime = (at: Date) => ({
  date: `${at.toISOString().slice(0, 10)}T00:00:00Z`,
  time: at.toISOString().slice(11, 16),
});

/** A project in the recording category, starting this many minutes from now */
const makeProject = async (startsIn: number) => {
  const start = minutesFromNow(startsIn);
  const { date, time } = dateAndTime(start);
  const [{ id }] = await query(
    `insert into app_public.projects
       (organization_id, category_id, slug, name, target_date, target_time)
     values ($1, $2, $3, 'P', $4, $5) returning id`,
    [orgId, categoryId, `p-${startsIn}`, date, time],
  );
  return { id: id as string, start };
};

const moveProject = async (projectId: string, startsIn: number) => {
  const start = minutesFromNow(startsIn);
  const { date, time } = dateAndTime(start);
  await query(
    `update app_public.projects set target_date = $2, target_time = $3
      where id = $1`,
    [projectId, date, time],
  );
  return start;
};

const takes = (projectId: string) =>
  query(
    `select * from app_public.capture_takes where project_id = $1
      order by created_at, started_at`,
    [projectId],
  );

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations
       (slug, name, time_zone, experimental_features_enabled)
     values ($1, 'Schedule', 'UTC', true) returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  // An hour long, recorded from 15 minutes before to 30 after
  [{ id: categoryId }] = await query(
    `insert into app_public.categories (organization_id, name, capture_auto_record)
     values ($1, 'Sunday', true) returning id`,
    [orgId],
  );
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

const autoWindow = async (projectId: string) => {
  const [row] = await query(
    `select app_public.projects_auto_capture_starts_at(p) as starts_at,
            app_public.projects_auto_capture_stops_at(p) as stops_at
       from app_public.projects p where p.id = $1`,
    [projectId],
  );
  return row as { starts_at: Date | null; stops_at: Date | null };
};

const at = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * MINUTE);

describe("recording from the category", () => {
  it("is worked out from the project's time, without storing anything", async () => {
    const { id, start } = await makeProject(120);
    expect(await autoWindow(id)).toEqual({
      starts_at: at(start, -15),
      stops_at: at(start, 90),
    });

    const moved = await moveProject(id, 180);
    expect((await autoWindow(id)).starts_at).toEqual(at(moved, -15));

    await run();
    expect(await takes(id)).toHaveLength(0);
  });

  it("starts once its time comes, from the planned start", async () => {
    // Began 5 minutes ago
    const { id, start } = await makeProject(10);
    await run();
    await run();
    const all = await takes(id);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      is_planned: false,
      started_by: null,
      started_at: at(start, -15),
      stops_at: at(start, 90),
    });
    expect(await autoWindow(id)).toEqual({ starts_at: null, stops_at: null });
  });

  it("isn't there when the category doesn't record", async () => {
    const { id } = await makeProject(10);
    await query(
      `update app_public.categories set capture_auto_record = false where id = $1`,
      [categoryId],
    );
    expect((await autoWindow(id)).starts_at).toBeNull();
    await run();
    expect(await takes(id)).toHaveLength(0);
  });

  it("isn't there without experimental features", async () => {
    const { id } = await makeProject(10);
    await query(
      `update app_public.organizations set experimental_features_enabled = false
        where id = $1`,
      [orgId],
    );
    await run();
    expect(await takes(id)).toHaveLength(0);
  });

  it("doesn't start when told not to record", async () => {
    const { id } = await makeProject(10);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, is_planned, cancelled_at)
       values ($1, $2, true, now())`,
      [orgId, id],
    );
    await run();
    expect(await takes(id)).toHaveLength(1);
  });

  it("gives way to a recording set by hand at the same time", async () => {
    const { id } = await makeProject(10);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, is_planned, started_at, stops_at)
       values ($1, $2, true, now() - interval '1 minute', now() + interval '1 hour')`,
      [orgId, id],
    );
    expect((await autoWindow(id)).starts_at).toBeNull();
    await run();
    expect(await takes(id)).toHaveLength(1);
  });

  it("still records alongside one set by hand at another time", async () => {
    const { id, start } = await makeProject(10);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, is_planned, started_at, stops_at)
       values ($1, $2, true, now() + interval '3 hours', now() + interval '4 hours')`,
      [orgId, id],
    );
    expect((await autoWindow(id)).starts_at).toEqual(at(start, -15));
    await run();
    expect(await takes(id)).toHaveLength(2);
  });

  it("only shortens its margins for one set by hand next to it", async () => {
    const { id, start } = await makeProject(120);
    // Starts 20 minutes after the service, inside the 30 minute margin
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, is_planned, started_at, stops_at)
       values ($1, $2, true, $3, $4)`,
      [orgId, id, at(start, 80), at(start, 180)],
    );
    expect(await autoWindow(id)).toEqual({
      starts_at: at(start, -15),
      stops_at: at(start, 80),
    });
  });

  it("starts with an id every server works out the same", async () => {
    const { id } = await makeProject(10);
    // The same service as the cloud has it: its id is the local copy's link
    const [{ id: cloudId }] = await query(
      `insert into app_public.projects
         (organization_id, category_id, slug, name, target_date, target_time)
       select organization_id, category_id, 'cloud', name, target_date, target_time
         from app_public.projects where id = $1
       returning id`,
      [id],
    );
    await query(
      `update app_public.projects set cloud_project_id = $2 where id = $1`,
      [id, cloudId],
    );
    const idOf = async (projectId: string, timeZone: string) => {
      const client = await pool.connect();
      try {
        await client.query(`set time zone '${timeZone}'`);
        const { rows } = await client.query(
          `select app_hidden.auto_capture_take_id(p) as id
             from app_public.projects p where p.id = $1`,
          [projectId],
        );
        return rows[0].id as string;
      } finally {
        await client.query("reset time zone");
        client.release();
      }
    };

    const expected = await idOf(cloudId, "UTC");
    expect(await idOf(id, "Asia/Jakarta")).toBe(expected);
    // Only one copy can record in one database
    await query(
      `update app_public.projects set category_id = null where id = $1`,
      [cloudId],
    );
    await run();
    expect((await takes(id))[0].id).toBe(expected);
  });

  it("leaves an earlier Record press to carry on", async () => {
    const { id } = await makeProject(10);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at)
       values ($1, $2, now() - interval '20 minutes')`,
      [orgId, id],
    );
    await run();
    const all = await takes(id);
    expect(all).toHaveLength(1);
    expect(all[0].stops_at).toBeNull();
  });

  it("isn't started again after Stop", async () => {
    const { id } = await makeProject(10);
    await run();
    await query(
      `update app_public.capture_takes set stopped_at = now() where project_id = $1`,
      [id],
    );
    await run();
    expect(await takes(id)).toHaveLength(1);
  });

  it("records the new time when the project moves to another day", async () => {
    const { id } = await makeProject(10);
    await run();
    await query(
      `update app_public.capture_takes set stopped_at = now() where project_id = $1`,
      [id],
    );
    const moved = await moveProject(id, 24 * 60);
    expect((await autoWindow(id)).starts_at).toEqual(at(moved, -15));
  });

  it("ignores a recording that ended before it", async () => {
    const { id } = await makeProject(10);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stopped_at)
       values ($1, $2, now() - interval '2 hours', now() - interval '1 hour')`,
      [orgId, id],
    );
    await run();
    expect(await takes(id)).toHaveLength(2);
  });
});

describe("a recording left running", () => {
  /** Pressed Record this many hours ago, optionally with a stop time */
  const pressedRecord = async (hoursAgo: number, stopsInHours?: number) => {
    // Days away, so the category doesn't record it too
    const { id } = await makeProject(5 * 24 * 60);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stops_at)
       values ($1, $2, now() - make_interval(hours => $3),
               now() + make_interval(hours => $4))`,
      [orgId, id, hoursAgo, stopsInHours ?? null],
    );
    const [take] = await takes(id);
    return take;
  };

  it("stops 12 hours after it started", async () => {
    const take = await pressedRecord(13);
    await run();
    const [after] = await takes(take.project_id);
    expect(after.stopped_at).toEqual(
      new Date(take.started_at.getTime() + 12 * 60 * MINUTE),
    );
    expect(after.stopped_by).toBeNull();
  });

  it("carries on before then", async () => {
    const take = await pressedRecord(11);
    await run();
    expect((await takes(take.project_id))[0].stopped_at).toBeNull();
  });

  it("leaves one with a stop time someone chose", async () => {
    const take = await pressedRecord(13, 1);
    await run();
    expect((await takes(take.project_id))[0].stopped_at).toBeNull();
  });
});
