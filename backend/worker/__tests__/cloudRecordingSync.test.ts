import { randomUUID } from "crypto";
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

import {
  TEST_DATABASE_URL,
  deleteTestUsers,
  poolFromUrl,
} from "../../__tests__/helpers";
import { introspectCloudSyncTables } from "../../backend-shared/src/cloud/sync/pluginTables/introspection";
import { syncProjectRecordings } from "../../backend-shared/src/cloud/sync/recordings/studio";
import {
  createSyncRun,
  setSyncRunClockOffset,
} from "../../backend-shared/src/cloud/sync/status";
import { WithPgClient } from "../../backend-shared/src/types";
import { FakeCloud, resetFakeCloud, startFakeCloud } from "./helpers/fakeCloud";

/** The studio's half of recording sync, against a fake cloud */

const ORG_PREFIX = "testrecordingsync";

let pool: Pool;
let fake: FakeCloud;
let projectId: string;
let cloudId: string;
let userId: string;
let connection: { id: string; host: string; session_cookie: string };

const withPgClient: WithPgClient = async (callback) => {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
};

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const sync = () =>
  syncProjectRecordings(withPgClient, connection, [
    { localId: projectId, cloudId },
  ]);

/** Changes recorded here, by the test user */
const recordHere = async (count: number) => {
  for (let i = 0; i < count; i++) {
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, author_user_id, author_kind, update)
       values ($1, now(), 'connection', $2, 'user', $3)`,
      [projectId, userId, Buffer.from([i])],
    );
  }
};

/** Changes recorded on the cloud */
const recordOnCloud = (count: number, from?: string) => {
  let rows = fake.recordings.get(cloudId);
  if (!rows) {
    rows = { updates: [], checkpoints: [] };
    fake.recordings.set(cloudId, rows);
  }
  for (let i = 0; i < count; i++) {
    rows.updates.push({
      id: fake.nextRecordingId(),
      uid: randomUUID(),
      at: "2026-12-06T09:00:00Z",
      source: "connection",
      authorName: "Someone on the cloud",
      authorKind: "user",
      authorCloudUserId: null,
      update: Buffer.from([i]).toString("base64"),
      from,
    });
  }
};

const syncedHere = () =>
  query(
    `select author_name from app_private.project_document_updates
      where project_id = $1 and origin = 'synced' order by id`,
    [projectId],
  );

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  const { tables } = await introspectCloudSyncTables(pool);
  fake = await startFakeCloud(tables);
});

afterAll(async () => {
  await fake.close();
});

beforeEach(async () => {
  resetFakeCloud(fake);
  cloudId = randomUUID();
  const [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Recording sync') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'service', 'Service') returning id`,
    [orgId],
  );
  [{ id: userId }] = await query(
    `select id from app_private.really_create_user(
       username := 'testuser_recsync', email := 'testuser_recsync@example.com',
       email_is_verified := true, name := 'Studio Person', avatar_url := null,
       password := 'TestUserPassword')`,
  );
  [connection] = await query(
    `insert into app_public.cloud_connections
       (organization_id, host, session_cookie, session_cookie_expiry,
        target_organization_slug)
     values ($1, $2, 'session=test', now() + interval '1 day', 'cloudorg')
     returning id, host, session_cookie`,
    [orgId, fake.url],
  );
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await deleteTestUsers();
});

describe("pushing", () => {
  it("sends what was recorded here once, named", async () => {
    await recordHere(3);
    expect(await sync()).toMatchObject({ pushed: 3, failed: 0 });

    const [push] = fake.recordingPushes;
    expect(push!.projectId).toBe(cloudId);
    expect(push!.updates.map((u) => u.authorName)).toEqual([
      "Studio Person",
      "Studio Person",
      "Studio Person",
    ]);

    expect(await sync()).toMatchObject({ pushed: 0 });
    await recordHere(1);
    expect(await sync()).toMatchObject({ pushed: 1 });
  });

  it("skips an older cloud quietly, and sends them once it's updated", async () => {
    await recordHere(2);
    recordOnCloud(1);
    fake.recordingMode = "old";
    expect(await sync()).toEqual({
      pushed: 0,
      pulled: 0,
      failed: 0,
      clockOffsetMs: null,
    });

    fake.recordingMode = "on";
    expect(await sync()).toMatchObject({ pushed: 2, pulled: 1 });
  });

  it("never sends back what it pulled", async () => {
    recordOnCloud(2);
    await sync();
    expect(await sync()).toMatchObject({ pushed: 0 });
    expect(fake.recordingPushes).toEqual([]);
  });
});

describe("pulling", () => {
  it("fetches the cloud's rows when there are new ones", async () => {
    recordOnCloud(2);
    expect(await sync()).toMatchObject({ pulled: 2 });
    expect(await syncedHere()).toEqual([
      { author_name: "Someone on the cloud" },
      { author_name: "Someone on the cloud" },
    ]);

    // Nothing new there, so no pull
    const pulls = fake.recordingPulls.length;
    expect(await sync()).toMatchObject({ pulled: 0 });
    expect(fake.recordingPulls.length).toBe(pulls);

    recordOnCloud(1);
    expect(await sync()).toMatchObject({ pulled: 1 });
    expect(await syncedHere()).toHaveLength(3);
  });

  it("gets other studios' changes, but not its own back", async () => {
    await recordHere(1);
    recordOnCloud(1, randomUUID());
    expect(await sync()).toMatchObject({ pushed: 1, pulled: 1 });
    expect(await syncedHere()).toHaveLength(1);
  });

  it("doesn't ask again for its own rows", async () => {
    await recordHere(3);
    await sync();
    const pulls = fake.recordingPulls.length;
    await sync();
    await sync();
    // One pull steps over them, then there's nothing new
    expect(fake.recordingPulls.length - pulls).toBe(1);
  });

  it("pages through a long backlog", async () => {
    fake.recordingPageSize = 2;
    recordOnCloud(5);
    expect(await sync()).toMatchObject({ pulled: 5 });
    expect(fake.recordingPulls).toHaveLength(3);
  });
});

it("splits a push under the size limit", async () => {
  // ~6 MB each once base64 encoded: two per 16 MB push
  for (let i = 0; i < 4; i++) {
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, update)
       values ($1, now(), 'server', $2)`,
      [projectId, Buffer.alloc(4_500_000, i)],
    );
  }
  expect(await sync()).toMatchObject({ pushed: 4 });
  expect(fake.recordingPushes.map((p) => p.updates.length)).toEqual([2, 2]);
});

describe("which cloud copy", () => {
  it("starts over when the project syncs with a different cloud copy", async () => {
    await recordHere(2);
    await sync();
    cloudId = randomUUID();
    expect(await sync()).toMatchObject({ pushed: 2 });
    expect(fake.recordingPushes.at(-1)!.projectId).toBe(cloudId);
  });

  it("carries on with the rest when a project is gone", async () => {
    await recordHere(1);
    expect(
      await syncProjectRecordings(withPgClient, connection, [
        { localId: randomUUID(), cloudId: randomUUID() },
        { localId: projectId, cloudId },
      ]),
    ).toMatchObject({ pushed: 1, failed: 0 });
  });
});

describe("the clock check", () => {
  it("measures how far off this server's clock is", async () => {
    fake.clockOffsetMs = 60_000;
    const { clockOffsetMs } = await sync();
    expect(Math.abs(clockOffsetMs! - 60_000)).toBeLessThan(1000);
  });

  it("keeps a wildly wrong clock in range", async () => {
    fake.clockOffsetMs = 400 * 24 * 60 * 60_000;
    expect(await sync()).toMatchObject({ clockOffsetMs: 2 ** 31 - 1 });
  });

  it("has no reading when the cloud can't answer", async () => {
    fake.recordingMode = "old";
    expect(await sync()).toMatchObject({ clockOffsetMs: null });
  });

  it("starts each run with the last reading, until it measures its own", async () => {
    const [{ organization_id: organizationId }] = await query(
      `select organization_id from app_public.cloud_connections where id = $1`,
      [connection.id],
    );
    const run = () =>
      createSyncRun(withPgClient, {
        organizationId,
        cloudConnectionId: connection.id,
        forceResync: false,
      });
    const offsetOf = async (id: string) =>
      (
        await query(
          `select clock_offset_ms from app_public.cloud_sync_runs where id = $1`,
          [id],
        )
      )[0].clock_offset_ms;

    expect(await offsetOf(await run())).toBeNull();
    await setSyncRunClockOffset(withPgClient, await run(), 60_000);
    expect(await offsetOf(await run())).toBe(60_000);
  });
});
