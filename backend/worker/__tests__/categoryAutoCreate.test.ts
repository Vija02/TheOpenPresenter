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
import task from "../src/tasks/categories__auto_create_projects";

const ORG_SLUG = "testautocreate";
const USERNAME = "testuser_autocreate";

let pool: Pool;
let orgId: string;
let ownerId: string;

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

const projects = async (categoryId: string) =>
  (
    await pool.query(
      `select name, creator_user_id,
          (target_date at time zone 'UTC')::date::text as date,
          target_time::text as time, document
        from app_public.projects where category_id = $1 and deleted_at is null
        order by target_date`,
      [categoryId],
    )
  ).rows;

const makeCategory = async (fields: Record<string, unknown> = {}) => {
  const values = {
    name: `Sunday Morning ${Math.random()}`,
    recurrence: "FREQ=WEEKLY;BYDAY=SU",
    start_time: "10:00",
    duration_minutes: 120,
    auto_create_projects: true,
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

const cleanUp = async () => {
  await pool.query(`delete from app_public.organizations where slug = $1`, [
    ORG_SLUG,
  ]);
  await pool.query(`delete from app_public.users where username = $1`, [
    USERNAME,
  ]);
};

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  await cleanUp();
  const {
    rows: [user],
  } = await pool.query(
    `select * from app_private.really_create_user(
      username := $1, email := 'autocreate@b.c', email_is_verified := true,
      name := 'Owner', avatar_url := null, password := 'abcdefghijkl')`,
    [USERNAME],
  );
  ownerId = user.id;
  const {
    rows: [org],
  } = await pool.query(
    `insert into app_public.organizations (slug, name) values ($1, 'Auto')
      returning id`,
    [ORG_SLUG],
  );
  orgId = org.id;
  await pool.query(
    `insert into app_public.organization_memberships
      (organization_id, user_id, is_owner) values ($1, $2, true)`,
    [orgId, ownerId],
  );
});

afterAll(cleanUp);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("making projects from a category's schedule", () => {
  it("makes next Sunday's the day after the last one, once", async () => {
    const categoryId = await makeCategory();
    // A Monday
    at("2026-12-07T09:00:00Z");
    await run();
    await run();

    const made = await projects(categoryId);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      name: "",
      creator_user_id: ownerId,
      date: "2026-12-13",
      time: "10:00:00",
    });
  });

  it("waits until the day after, so the day's own one is still current", async () => {
    const categoryId = await makeCategory();
    // Sunday itself
    at("2026-12-13T20:00:00Z");
    await run();
    const made = await projects(categoryId);
    expect(made.map((p) => p.date)).toEqual(["2026-12-13"]);

    at("2026-12-14T01:00:00Z");
    await run();
    expect((await projects(categoryId)).map((p) => p.date)).toEqual([
      "2026-12-13",
      "2026-12-20",
    ]);
  });

  it("doesn't make one again after it's deleted", async () => {
    const categoryId = await makeCategory();
    at("2026-12-07T09:00:00Z");
    await run();
    await pool.query(`delete from app_public.projects where category_id = $1`, [
      categoryId,
    ]);
    await run();
    expect(await projects(categoryId)).toHaveLength(0);
  });

  it("starts afresh when the schedule moves to an earlier day", async () => {
    const categoryId = await makeCategory();
    at("2026-12-07T09:00:00Z");
    await run();
    // Sundays become Saturdays, so the next one is before the one just made
    at("2026-12-08T09:00:00Z");
    await pool.query(
      `update app_public.categories set recurrence = 'FREQ=WEEKLY;BYDAY=SA'
        where id = $1`,
      [categoryId],
    );
    await run();
    expect((await projects(categoryId)).map((p) => p.date)).toEqual([
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("leaves a date alone if they already made one for it", async () => {
    const categoryId = await makeCategory();
    await pool.query(
      `insert into app_public.projects
        (organization_id, name, slug, category_id, target_date)
        values ($1, 'Carols', 'carols', $2, '2026-12-13T00:00:00Z')`,
      [orgId, categoryId],
    );
    at("2026-12-07T09:00:00Z");
    await run();
    expect((await projects(categoryId)).map((p) => p.name)).toEqual(["Carols"]);
  });

  it("starts each one as a copy of the category's default project", async () => {
    const {
      rows: [template],
    } = await pool.query(
      `insert into app_public.projects (organization_id, name, slug, document)
        values ($1, 'Template', 'template', '\\x0102'::bytea) returning id`,
      [orgId],
    );
    const categoryId = await makeCategory({
      template_project_id: template.id,
    });
    at("2026-12-07T09:00:00Z");
    await run();
    const [made] = await projects(categoryId);
    expect(Buffer.from(made.document).toString("hex")).toBe("0102");
  });

  it("leaves it to the cloud when this is a mirror of it", async () => {
    const categoryId = await makeCategory();
    await pool.query(
      `insert into app_public.cloud_connections
        (organization_id, host, session_cookie, session_cookie_expiry,
         target_organization_slug)
        values ($1, 'https://cloud.example', 'cookie', now() + interval '1 day', 'cloud-org')`,
      [orgId],
    );
    try {
      at("2026-12-07T09:00:00Z");
      await run();
      expect(await projects(categoryId)).toHaveLength(0);
    } finally {
      await pool.query(
        `delete from app_public.cloud_connections where organization_id = $1`,
        [orgId],
      );
    }
  });

  it("only does it when it's turned on", async () => {
    const categoryId = await makeCategory({ auto_create_projects: false });
    at("2026-12-07T09:00:00Z");
    await run();
    expect(await projects(categoryId)).toHaveLength(0);
  });
});
