import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import task from "../src/tasks/categories__auto_present";

const ORG_SLUG = "testautopresent";

let pool: Pool;
let orgId: string;
let screenIds: string[];

const run = () =>
  task({}, {
    withPgClient: async (callback: any) => {
      const client = await pool.connect();
      try {
        return await callback(client);
      } finally {
        client.release();
      }
    },
    logger: { info: () => {}, error: () => {} },
  } as any);

const at = (iso: string) => vi.setSystemTime(new Date(iso));

const shown = async () =>
  (
    await pool.query(
      `select current_project_id from app_public.screens
        where id = any($1) order by name`,
      [screenIds],
    )
  ).rows.map((r) => r.current_project_id);

const makeCategory = async (fields: Record<string, unknown> = {}) => {
  const values = {
    name: `Sunday Morning ${Math.random()}`,
    start_time: "10:00",
    duration_minutes: 90,
    auto_present: true,
    auto_present_screen_ids: screenIds,
    ...fields,
  };
  const keys = Object.keys(values);
  const {
    rows: [category],
  } = await pool.query(
    `insert into app_public.categories (organization_id, ${keys.join(", ")})
      values ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")})
      returning id`,
    [orgId, ...Object.values(values)],
  );
  return category.id as string;
};

const makeProject = async (categoryId: string, date: string) => {
  const {
    rows: [project],
  } = await pool.query(
    `insert into app_public.projects (organization_id, name, slug, category_id, target_date)
      values ($1, '', $2, $3, ($4::date)::timestamp at time zone 'UTC')
      returning id`,
    [orgId, `p-${Math.random()}`, categoryId, date],
  );
  return project.id as string;
};

const cleanUp = () =>
  pool.query(`delete from app_public.organizations where slug = $1`, [
    ORG_SLUG,
  ]);

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  await cleanUp();
  const {
    rows: [org],
  } = await pool.query(
    `insert into app_public.organizations (slug, name, time_zone)
      values ($1, 'Auto', 'Europe/London') returning id`,
    [ORG_SLUG],
  );
  orgId = org.id;
});

afterAll(cleanUp);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  await pool.query(
    `delete from app_public.categories where organization_id = $1`,
    [orgId],
  );
  await pool.query(
    `delete from app_public.screens where organization_id = $1`,
    [orgId],
  );
  const { rows } = await pool.query(
    `insert into app_public.screens (organization_id, name, slug)
      select $1, name, name from unnest(array['a-stage', 'b-hall']) name
      returning id`,
    [orgId],
  );
  screenIds = rows.map((r) => r.id);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("showing a category's project on its screens", () => {
  it("switches the screens the lead time before, in the org's zone, once", async () => {
    const categoryId = await makeCategory();
    const project = await makeProject(categoryId, "2026-07-05");

    // 10:00 London summer time is 09:00 UTC, so 08:30 is 30 minutes before
    at("2026-07-05T08:29:00Z");
    await run();
    expect(await shown()).toEqual([null, null]);

    at("2026-07-05T08:30:00Z");
    await run();
    expect(await shown()).toEqual([project, project]);

    await pool.query(
      `update app_public.screens set current_project_id = null where id = $1`,
      [screenIds[0]],
    );
    at("2026-07-05T09:00:00Z");
    await run();
    expect(await shown()).toEqual([null, project]);
  });

  it("uses the category's lead time, and only its screens", async () => {
    const categoryId = await makeCategory({
      auto_present_lead_minutes: 0,
      auto_present_screen_ids: [screenIds[1]],
    });
    const project = await makeProject(categoryId, "2026-12-06");

    at("2026-12-06T09:59:00Z");
    await run();
    expect(await shown()).toEqual([null, null]);
    at("2026-12-06T10:00:00Z");
    await run();
    expect(await shown()).toEqual([null, project]);
  });

  it("does nothing when off, or once it has ended", async () => {
    const off = await makeCategory({ auto_present: false });
    await makeProject(off, "2026-12-06");
    at("2026-12-06T09:45:00Z");
    await run();
    expect(await shown()).toEqual([null, null]);

    const late = await makeCategory();
    await makeProject(late, "2026-12-13");
    // 10:00 to 11:30, and it's now 11:30
    at("2026-12-13T11:30:00Z");
    await run();
    expect(await shown()).toEqual([null, null]);
  });
});
