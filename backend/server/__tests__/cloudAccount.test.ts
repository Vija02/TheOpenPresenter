import { type Server, createServer } from "node:http";
import { type AddressInfo } from "node:net";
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
import { refreshCloudAccount } from "../../backend-shared/src/cloud/cloudAccount";

const ORG_PREFIX = "testcloudaccount";

let pool: Pool;
let server: Server;
let host: string;
let currentUser: Record<string, unknown> | null;
let cookieSeen: string | undefined;

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  // The cloud's GraphQL endpoint, answering `currentUser` only
  server = createServer((req, res) => {
    cookieSeen = req.headers.cookie;
    req.resume();
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: { currentUser } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

let connection: { id: string; host: string; session_cookie: string };

beforeEach(async () => {
  const {
    rows: [org],
  } = await pool.query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Cloud account') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  const {
    rows: [row],
  } = await pool.query(
    `insert into app_public.cloud_connections
       (organization_id, host, session_cookie, session_cookie_expiry)
     values ($1, $2, 'connect.sid=abc', now() + interval '1 day')
     returning id`,
    [org.id, host],
  );
  connection = { id: row.id, host, session_cookie: "connect.sid=abc" };
});

afterEach(async () => {
  await pool.query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

const stored = async () =>
  (
    await pool.query(
      `select cloud_user_id, cloud_user_name
         from app_public.cloud_connections where id = $1`,
      [connection.id],
    )
  ).rows[0];

describe("refreshCloudAccount", () => {
  it("stores the account the connection is logged in as", async () => {
    currentUser = {
      __typename: "User",
      id: "00000000-0000-4000-8000-000000000001",
      name: "Michael",
      username: "michael",
    };
    await refreshCloudAccount(pool, connection);

    expect(cookieSeen).toBe("connect.sid=abc");
    expect(await stored()).toEqual({
      cloud_user_id: "00000000-0000-4000-8000-000000000001",
      cloud_user_name: "Michael",
    });
  });

  it("falls back to the username, and leaves it when logged out", async () => {
    currentUser = {
      __typename: "User",
      id: "00000000-0000-4000-8000-000000000002",
      name: "",
      username: "michael",
    };
    await refreshCloudAccount(pool, connection);
    expect((await stored()).cloud_user_name).toBe("michael");

    currentUser = null;
    await refreshCloudAccount(pool, connection);
    expect((await stored()).cloud_user_name).toBe("michael");
  });
});
