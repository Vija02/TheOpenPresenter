import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  TEST_DATABASE_URL,
  createSession,
  createUsers,
  deleteTestUsers,
} from "../../__tests__/helpers";
import { getPostGraphileOptions } from "../src/graphile.config";
import { userAppFromUserAgent } from "../src/utils/userApps";

const CHROME =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko)";
const STUDIO = `${CHROME} studio/1.3.0 Chrome/150.0.7871.250 Electron/43.7.7 Safari/537.36`;
const MOBILE = `${CHROME} Version/4.0 Chrome/150.0.0.0 Mobile Safari/537.36 TheOpenPresenterMobile/1.2.0`;

describe("userAppFromUserAgent", () => {
  it("recognises our apps", () => {
    expect(userAppFromUserAgent(STUDIO)).toEqual({
      app: "studio",
      version: "1.3.0",
    });
    expect(userAppFromUserAgent(MOBILE)).toEqual({
      app: "mobile",
      version: "1.2.0",
    });
    expect(userAppFromUserAgent("TheOpenPresenterMobile/1.2.0")?.app).toBe(
      "mobile",
    );
  });

  it("ignores browsers and other Electron apps", () => {
    for (const userAgent of [
      undefined,
      `${CHROME} Chrome/150.0.0.0 Safari/537.36`,
      STUDIO.replace("studio/", "electron-screen/"),
      STUDIO.replace("studio/", "cherry-studio/"),
    ]) {
      expect(userAppFromUserAgent(userAgent)).toBeNull();
    }
  });
});

describe("the apps a user has used", () => {
  let pool: Pool;
  let userId: string;
  let sessionId: string;

  const request = (userAgent: string, session = {}) =>
    (getPostGraphileOptions({ rootPgPool: pool }).pgSettings as any)({
      user: { session_id: sessionId },
      headers: { "user-agent": userAgent },
      session,
    });
  const rows = async () =>
    (
      await pool.query(
        `select app, version, last_seen_at > now() - interval '1 minute' as recent
         from app_private.user_apps where user_id = $1 order by app`,
        [userId],
      )
    ).rows;

  beforeAll(() => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
  });
  beforeEach(async () => {
    await deleteTestUsers();
    const [user] = await createUsers(pool as any, 1, true);
    userId = user.id;
    sessionId = (await createSession(pool as any, userId)).uuid;
  });
  afterAll(async () => {
    await deleteTestUsers();
    await pool.end();
  });

  it("keeps one row per app, refreshed once it is old", async () => {
    await request(STUDIO);
    await request(MOBILE);
    await request(STUDIO.replace("1.3.0", "1.4.0"));
    expect(await rows()).toEqual([
      { app: "mobile", version: "1.2.0", recent: true },
      { app: "studio", version: "1.3.0", recent: true },
    ]);

    await pool.query(
      `update app_private.user_apps set last_seen_at = now() - interval '1 day'
       where user_id = $1`,
      [userId],
    );
    await request(STUDIO.replace("1.3.0", "1.4.0"));
    expect(await rows()).toEqual([
      { app: "mobile", version: "1.2.0", recent: false },
      { app: "studio", version: "1.4.0", recent: true },
    ]);
  });

  it("skips browsers and impersonation", async () => {
    await request(`${CHROME} Chrome/150.0.0.0 Safari/537.36`);
    await request(STUDIO, { impersonatorSessionId: "admin" });
    expect(await rows()).toEqual([]);
  });
});
