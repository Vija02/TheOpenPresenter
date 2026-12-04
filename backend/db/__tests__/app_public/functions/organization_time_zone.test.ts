import { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { becomeRoot, becomeUser, createUsers, withRootDb } from "../../helpers";

let seq = 0;
const unique = (prefix: string) => `${prefix}-${Date.now()}-${++seq}`;

const createOrg = async (client: PoolClient, timeZone: string | null) => {
  const {
    rows: [org],
  } = await client.query(
    `select * from app_public.create_organization($1, 'Church', time_zone => $2)`,
    [unique("tz"), timeZone],
  );
  return org;
};

describe("organization time zone", () => {
  it("takes the browser's zone, else UTC, and refuses an unknown one", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      expect((await createOrg(client, "Asia/Jakarta")).time_zone).toBe(
        "Asia/Jakarta",
      );
      expect((await createOrg(client, null)).time_zone).toBe("UTC");
      // One the database doesn't know doesn't stop sign-up
      const org = await createOrg(client, "Mars/Olympus");
      expect(org.time_zone).toBe("UTC");

      await client.query("savepoint bad");
      await expect(
        client.query(
          `update app_public.organizations set time_zone = 'Mars/Olympus' where id = $1`,
          [org.id],
        ),
      ).rejects.toThrow(/Unknown time zone/);
      await client.query("rollback to savepoint bad");
    }));
});

describe("project_window", () => {
  it("is the day and time in the organization's zone, for the category's length", () =>
    withRootDb(async (client) => {
      const [user] = await createUsers(client, 1);
      await becomeUser(client, user.id);
      const org = await createOrg(client, "Europe/London");
      await becomeRoot(client);
      const {
        rows: [category],
      } = await client.query(
        `insert into app_public.categories (organization_id, name, start_time, duration_minutes, sort_order)
         values ($1, 'Sunday', '10:30', 90, 99) returning id`,
        [org.id],
      );
      const window = async (
        date: string,
        time: string | null,
        categoryId: string | null,
      ) => {
        const {
          rows: [row],
        } = await client.query(
          `with p as (
             insert into app_public.projects (organization_id, name, slug, category_id, target_date, target_time)
             values ($1, '', $2, $3, ($4::date)::timestamp at time zone 'UTC', $5)
             returning *
           )
           select lower(w) as starts, upper(w) as ends
           from p, app_hidden.project_window(p) w`,
          [org.id, unique("p"), categoryId, date, time],
        );
        return [row.starts.toISOString(), row.ends.toISOString()];
      };

      // British Summer Time: an hour ahead of UTC
      expect(await window("2026-07-05", null, category.id)).toEqual([
        "2026-07-05T09:30:00.000Z",
        "2026-07-05T11:00:00.000Z",
      ]);
      // Its own time wins over the category's
      expect(await window("2026-12-06", "18:00", category.id)).toEqual([
        "2026-12-06T18:00:00.000Z",
        "2026-12-06T19:30:00.000Z",
      ]);
      // No category: an hour
      expect(await window("2026-12-06", "18:00", null)).toEqual([
        "2026-12-06T18:00:00.000Z",
        "2026-12-06T19:00:00.000Z",
      ]);
      // No time at all: the whole day
      expect(await window("2026-07-05", null, null)).toEqual([
        "2026-07-04T23:00:00.000Z",
        "2026-07-05T23:00:00.000Z",
      ]);
    }));
});
