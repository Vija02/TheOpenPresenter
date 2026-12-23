import { runPluginMigrations } from "@repo/base-plugin/server";
import path from "path";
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
import { syncPluginTables } from "../../backend-shared/src/cloud/sync/pluginTables/sync";
import { WithPgClient } from "../../backend-shared/src/types";
import {
  CLOUD_ORG_ID,
  FakeCloud,
  resetFakeCloud,
  startFakeCloud,
} from "./helpers/fakeCloud";

/**
 * The local half of plugin table sync, against a real database and a fake
 * cloud. The cloud's own SQL is tested in cloudPluginTableServe.test.ts.
 */

const SONGS = "plugin_lyrics_presenter.saved_song";
const SETLIST_SOURCES = "plugin_lyrics_presenter.setlist_source";
const BIBLE_PREFERENCES = "plugin_bible.bible_preference";
const RECENT_SONGS = "plugin_lyrics_presenter.recent_song";
const CATEGORIES = "app_public.categories";
const UPLOAD_LINKS = "plugin_slides.upload_link";
const UPLOADS = "plugin_slides.upload_link_upload";
const ORG_PREFIX = "testpluginsync";

type Row = Record<string, unknown>;

let pool: Pool;
let fake: FakeCloud;
let orgId: string;
let userId: string;
let connection: {
  id: string;
  host: string;
  session_cookie: string;
  organization_id: string;
  target_organization_slug: string;
};

const withPgClient: WithPgClient = async (callback) => {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
};

const sync = (forceResync = false) =>
  syncPluginTables(withPgClient, connection, { forceResync });

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const SONG_ID = "5a1e0000-0000-4000-8000-000000000001";
const CLOUD_USER_ID = "c1000000-0000-4000-8000-000000000001";

/** A `saved_song` row as the cloud's `to_jsonb` would serialize it. */
const cloudSong = (title: string, updatedAt: string): Row => ({
  id: SONG_ID,
  organization_id: CLOUD_ORG_ID,
  created_by_user_id: CLOUD_USER_ID,
  title,
  author: null,
  album: null,
  content: `${title} lyrics`,
  source: "manual",
  external_id: null,
  song: { title },
  video_backgrounds: [],
  created_at: "2026-01-01T00:00:00+00:00",
  updated_at: updatedAt,
});

const localSongs = () =>
  query(
    `select id, title, created_by_user_id from ${SONGS}
     where organization_id = $1 order by title`,
    [orgId],
  );

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  // The test database only has core migrations; plugins migrate at boot.
  const plugins = path.join(__dirname, "../../../plugins");
  await runPluginMigrations(pool, [
    {
      pluginName: "lyrics-presenter",
      migrationsPath: path.join(plugins, "lyrics-presenter/migrations"),
    },
    {
      pluginName: "bible",
      migrationsPath: path.join(plugins, "bible/migrations"),
    },
    {
      pluginName: "slides",
      migrationsPath: path.join(plugins, "slides/migrations"),
    },
  ]);
  const { tables } = await introspectCloudSyncTables(pool);
  fake = await startFakeCloud(tables);
});

afterAll(async () => {
  await fake.close();
});

beforeEach(async () => {
  resetFakeCloud(fake);

  // Sync commits its own transactions, so tests write real rows and clean up
  // by org instead of rolling back.
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Plugin sync') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  // New orgs get default categories; start from none so each test stages
  // exactly what it needs.
  await query(`delete from ${CATEGORIES} where organization_id = $1`, [orgId]);
  [{ id: userId }] = await query(
    `select id from app_private.really_create_user(
       username := 'testuser_pluginsync', email := 'testuser_pluginsync@example.com',
       email_is_verified := true, name := 'Plugin Sync', avatar_url := null,
       password := 'TestUserPassword')`,
  );
  [connection] = await query(
    `insert into app_public.cloud_connections
       (organization_id, host, session_cookie, session_cookie_expiry, target_organization_slug)
     values ($1, $2, 'session=test', now() + interval '1 day', 'cloudorg')
     returning id, host, session_cookie, organization_id, target_organization_slug`,
    [orgId, fake.url],
  );
});

afterEach(async () => {
  // Cascades to plugin rows, the connection and its sync state.
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await deleteTestUsers();
});

describe("syncPluginTables", () => {
  it("pulls a new cloud row under its cloud id, into the local org", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00.000001+00:00"),
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 1, conflicts: 0, failedTables: 0 });
    // The cloud's user means nothing here, so it is cleared.
    expect(await localSongs()).toEqual([
      { id: SONG_ID, title: "Amazing Grace", created_by_user_id: null },
    ]);
  });

  it("downloads nothing when the cloud has not changed", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00.000001+00:00"),
    ]);
    await sync();
    fake.downloaded.clear();

    const result = await sync();

    expect(result.pulled).toBe(0);
    expect(fake.downloaded.get(SONGS)).toBeUndefined();
  });

  it("applies an edit made only on the cloud", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace (Live)", "2026-01-02T00:00:00+00:00"),
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 1, conflicts: 0 });
    expect((await localSongs()).map((s) => s.title)).toEqual([
      "Amazing Grace (Live)",
    ]);
  });

  it("pushes an edit made only locally, based on the cloud row it saw", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    await query(`update ${SONGS} set title = 'Edited here' where id = $1`, [
      SONG_ID,
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 0, pushed: 1, pushRejected: 0 });
    expect(fake.pushed.get(SONGS)).toMatchObject([
      {
        key: { id: SONG_ID },
        expectedUpdatedAt: "2026-01-01T00:00:00+00:00",
        row: { title: "Edited here" },
      },
    ]);
    expect(fake.tables.get(SONGS)![0]).toMatchObject({ title: "Edited here" });
    expect((await localSongs()).map((s) => s.title)).toEqual(["Edited here"]);
  });

  it("keeps the local side of a two-sided edit as a conflicted copy", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    await query(`update ${SONGS} set title = 'Edited here' where id = $1`, [
      SONG_ID,
    ]);
    fake.tables.set(SONGS, [
      cloudSong("Edited on cloud", "2026-01-02T00:00:00+00:00"),
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 1, conflicts: 1 });
    const songs = await localSongs();
    expect(songs.map((s) => s.title)).toEqual([
      "Edited here (conflicted copy)",
      "Edited on cloud",
    ]);
    // The cloud's version keeps the id, so documents linked to it follow.
    expect(songs.find((s) => s.title === "Edited on cloud")!.id).toBe(SONG_ID);
    // The kept copy is new here, so it goes up in the same sync.
    expect(result.pushed).toBe(1);
    expect(
      fake.tables
        .get(SONGS)!
        .map((r) => r.title)
        .sort(),
    ).toEqual(["Edited here (conflicted copy)", "Edited on cloud"]);
  });

  it("applies a cloud delete to a row untouched here", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    fake.tables.set(SONGS, []);

    const result = await sync();

    expect(result).toMatchObject({ deletedLocally: 1, pushed: 0 });
    expect(await localSongs()).toEqual([]);
  });

  it("matches composite keys and keeps local user attribution on overwrite", async () => {
    await query(
      `insert into ${SETLIST_SOURCES} (organization_id, source, enabled, enabled_by_user_id)
       values ($1, 'myworshiplist', true, $2)`,
      [orgId, userId],
    );
    const cloudSource = (enabled: boolean, updatedAt: string) => ({
      organization_id: CLOUD_ORG_ID,
      source: "myworshiplist",
      enabled,
      enabled_by_user_id: CLOUD_USER_ID,
      created_at: "2026-01-01T00:00:00+00:00",
      updated_at: updatedAt,
    });
    // Same content on both sides: recorded as synced, nothing written.
    fake.tables.set(SETLIST_SOURCES, [
      cloudSource(true, "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    fake.tables.set(SETLIST_SOURCES, [
      cloudSource(false, "2026-01-02T00:00:00+00:00"),
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 1, conflicts: 0 });
    expect(
      await query(
        `select source, enabled, enabled_by_user_id from ${SETLIST_SOURCES}
         where organization_id = $1`,
        [orgId],
      ),
    ).toEqual([
      { source: "myworshiplist", enabled: false, enabled_by_user_id: userId },
    ]);
  });

  it("lets the cloud win for a one-row-per-org table", async () => {
    await query(
      `insert into ${BIBLE_PREFERENCES} (organization_id, languages) values ($1, '["en"]')`,
      [orgId],
    );
    fake.tables.set(BIBLE_PREFERENCES, [
      {
        // A different id: the org, not the id, identifies this row.
        id: "b1000000-0000-4000-8000-000000000001",
        organization_id: CLOUD_ORG_ID,
        languages: ["id"],
        translation_ids: [],
        primary_translation_id: null,
        favorite_translation_ids: [],
        created_at: "2026-01-01T00:00:00+00:00",
        updated_at: "2026-01-01T00:00:00+00:00",
      },
    ]);

    const result = await sync();

    expect(result).toMatchObject({ pulled: 1, conflicts: 1 });
    expect(
      await query(
        `select languages from ${BIBLE_PREFERENCES} where organization_id = $1`,
        [orgId],
      ),
    ).toEqual([{ languages: ["id"] }]);
  });

  it("downloads everything again on a forced resync", async () => {
    fake.tables.set(SONGS, [
      cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
    ]);
    await sync();
    fake.downloaded.clear();

    await sync(true);

    expect(fake.downloaded.get(SONGS)).toEqual([{ id: SONG_ID }]);
  });

  it("skips quietly when the cloud predates plugin sync", async () => {
    fake.unsupported = true;

    const result = await sync();

    expect(result).toMatchObject({ pulled: 0, failedTables: 0 });
  });

  describe("recent_song", () => {
    const cloudUse = (id: string, usedAt: string): Row => ({
      id,
      organization_id: CLOUD_ORG_ID,
      saved_song_id: SONG_ID,
      created_at: usedAt,
      updated_at: usedAt,
    });
    const localUses = () =>
      query(
        `select id, saved_song_id, created_at from ${RECENT_SONGS}
         where organization_id = $1`,
        [orgId],
      );

    it("pulls uses after their song, keeping when they happened", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      fake.tables.set(RECENT_SONGS, [
        cloudUse(
          "0e000000-0000-4000-8000-000000000001",
          "2026-01-03T09:30:00+00:00",
        ),
      ]);

      await sync();

      // Same sync as the song: the song table is pulled first.
      expect(await localUses()).toEqual([
        {
          id: "0e000000-0000-4000-8000-000000000001",
          saved_song_id: SONG_ID,
          created_at: new Date("2026-01-03T09:30:00Z"),
        },
      ]);
    });

    it("skips a use whose song is not here, without failing the rest", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      await sync();
      // Deleted here: the cloud still has uses pointing at it.
      await query(`delete from ${SONGS} where id = $1`, [SONG_ID]);
      fake.tables.set(SONGS, []);
      fake.tables.set(RECENT_SONGS, [
        cloudUse(
          "0e000000-0000-4000-8000-000000000002",
          "2026-01-03T09:30:00+00:00",
        ),
      ]);

      const result = await sync();

      expect(result.failedTables).toBe(0);
      expect(await localUses()).toEqual([]);
    });
  });

  describe("two-way", () => {
    const insertLocalSong = (id: string, title: string) =>
      query(
        `insert into ${SONGS} (id, organization_id, created_by_user_id, title, song)
         values ($1, $2, $3, $4, $5)`,
        [id, orgId, userId, title, { title }],
      );
    const LOCAL_SONG_ID = "10ca1000-0000-4000-8000-000000000001";

    it("pushes a row created here once, then leaves it", async () => {
      await insertLocalSong(LOCAL_SONG_ID, "Written offline");

      const result = await sync();

      expect(result).toMatchObject({ pushed: 1, pushRejected: 0 });
      expect(fake.pushed.get(SONGS)).toMatchObject([
        { key: { id: LOCAL_SONG_ID }, expectedUpdatedAt: null },
      ]);
      // Our id becomes the cloud's id, so documents linked to it still work.
      expect(fake.tables.get(SONGS)).toMatchObject([
        { id: LOCAL_SONG_ID, title: "Written offline" },
      ]);

      fake.pushed.clear();
      fake.downloaded.clear();
      const again = await sync();

      expect(again).toMatchObject({ pulled: 0, pushed: 0 });
      expect(fake.pushed.get(SONGS)).toBeUndefined();
      expect(fake.downloaded.get(SONGS)).toBeUndefined();
    });

    it("pushes more than the cloud reads per request, in parts", async () => {
      // About 600kb of lyrics, over the cloud's 100kb request limit.
      await query(
        `insert into ${SONGS} (organization_id, title, content, song)
         select $1, 'Song ' || n, repeat('la ', 1000), '{}'
         from generate_series(1, 200) n`,
        [orgId],
      );

      expect(await sync()).toMatchObject({ pushed: 200, pushRejected: 0 });
      expect(fake.tables.get(SONGS)).toHaveLength(200);
    });

    it("pushes a delete made here", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      await sync();
      await query(`delete from ${SONGS} where id = $1`, [SONG_ID]);

      const result = await sync();

      expect(result.pushed).toBe(1);
      expect(fake.tables.get(SONGS)).toEqual([]);
    });

    it("keeps a row edited here that the cloud deleted, and puts it back", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      await sync();
      await query(`update ${SONGS} set title = 'Still needed' where id = $1`, [
        SONG_ID,
      ]);
      fake.tables.set(SONGS, []);

      const result = await sync();

      expect(result).toMatchObject({ deletedLocally: 0, pushed: 1 });
      expect((await localSongs()).map((s) => s.title)).toEqual([
        "Still needed",
      ]);
      expect(fake.tables.get(SONGS)).toMatchObject([
        { id: SONG_ID, title: "Still needed" },
      ]);
    });

    it("brings back a row deleted here that the cloud edited", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      await sync();
      await query(`delete from ${SONGS} where id = $1`, [SONG_ID]);
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace (Live)", "2026-01-02T00:00:00+00:00"),
      ]);

      const result = await sync();

      expect(result).toMatchObject({ pulled: 1, pushed: 0 });
      expect(fake.pushed.get(SONGS)).toBeUndefined();
      expect((await localSongs()).map((s) => s.title)).toEqual([
        "Amazing Grace (Live)",
      ]);
    });

    it("keeps a rejected push and sends it again next sync", async () => {
      await insertLocalSong(LOCAL_SONG_ID, "Written offline");
      fake.rejectPushes = true;

      const rejected = await sync();

      expect(rejected).toMatchObject({ pushed: 0, pushRejected: 1 });
      expect(await localSongs()).toHaveLength(1);

      fake.rejectPushes = false;
      const retried = await sync();

      expect(retried).toMatchObject({ pushed: 1, pushRejected: 0 });
    });

    it("pushes a use after the song it refers to", async () => {
      await insertLocalSong(LOCAL_SONG_ID, "Written offline");
      await query(
        `insert into ${RECENT_SONGS} (id, organization_id, saved_song_id, created_at)
         values ('0e000000-0000-4000-8000-000000000009', $1, $2, '2026-03-01T10:00:00Z')`,
        [orgId, LOCAL_SONG_ID],
      );

      await sync();

      expect(fake.tables.get(RECENT_SONGS)).toMatchObject([
        {
          saved_song_id: LOCAL_SONG_ID,
          created_at: "2026-03-01T10:00:00+00:00",
        },
      ]);
      expect(fake.tables.get(SONGS)).toHaveLength(1);
    });

    it("leaves local rows alone when the cloud refuses the organization", async () => {
      fake.tables.set(SONGS, [
        cloudSong("Amazing Grace", "2026-01-01T00:00:00+00:00"),
      ]);
      await sync();
      fake.orgMissing = true;

      const result = await sync();

      expect(result.failedTables).toBeGreaterThan(0);
      expect(await localSongs()).toHaveLength(1);
    });
  });

  describe("categories", () => {
    const cloudCategory = (name: string): Row => ({
      id: "ca700000-0000-4000-8000-000000000001",
      name,
      organization_id: CLOUD_ORG_ID,
      created_at: "2026-01-01T00:00:00+00:00",
      updated_at: "2026-01-01T00:00:00+00:00",
    });
    const localCategories = () =>
      query(
        `select id, name from ${CATEGORIES} where organization_id = $1 order by name`,
        [orgId],
      );

    it("matches by name, keeping each side's own id", async () => {
      const [{ id: localId }] = await query(
        `insert into ${CATEGORIES} (organization_id, name) values ($1, 'Sunday') returning id`,
        [orgId],
      );
      fake.tables.set(CATEGORIES, [cloudCategory("Sunday")]);

      const result = await sync();

      // Projects refer to categories by id, so the local id must not change.
      expect(await localCategories()).toEqual([
        { id: localId, name: "Sunday" },
      ]);
      expect(result).toMatchObject({ pulled: 0, conflicts: 0, pushed: 0 });
    });

    it("pushes a rename as a delete of the old name and a create of the new", async () => {
      fake.tables.set(CATEGORIES, [cloudCategory("Sunday")]);
      await sync();
      await query(
        `update ${CATEGORIES} set name = 'Sunday AM'
         where organization_id = $1 and name = 'Sunday'`,
        [orgId],
      );

      const result = await sync();

      expect(result).toMatchObject({ pushed: 2, pushRejected: 0 });
      expect(fake.tables.get(CATEGORIES)!.map((r) => r.name)).toEqual([
        "Sunday AM",
      ]);
    });

    // Its default project is usually in the category itself, and projects
    // sync after categories, so neither may wait for the other.
    describe("default project", () => {
      const CLOUD_PROJECT_ID = "c2000000-0000-4000-8000-000000000002";
      const templates = () =>
        query(
          `select name, template_project_id from ${CATEGORIES} where organization_id = $1`,
          [orgId],
        );
      const cloudEaster = () =>
        fake.tables.get(CATEGORIES)!.find((r) => r.name === "Easter");

      it("pulls a category before its default project, then links it", async () => {
        fake.tables.set(CATEGORIES, [
          { ...cloudCategory("Easter"), template_project_id: CLOUD_PROJECT_ID },
        ]);

        expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
        expect(await templates()).toEqual([
          { name: "Easter", template_project_id: null },
        ]);

        const [{ id: projectId }] = await query(
          `insert into app_public.projects
             (organization_id, slug, name, cloud_project_id, cloud_connection_id)
           values ($1, 'easter', 'Easter', $2, $3) returning id`,
          [orgId, CLOUD_PROJECT_ID, connection.id],
        );
        expect(await sync()).toMatchObject({ pulled: 1 });
        expect(await templates()).toEqual([
          { name: "Easter", template_project_id: projectId },
        ]);
        expect(await sync()).toMatchObject({ pulled: 0, pushed: 0 });
      });

      it("pushes a category before its default project, then links it", async () => {
        const [{ id: projectId }] = await query(
          `insert into app_public.projects (organization_id, slug, name)
           values ($1, 'easter', 'Easter') returning id`,
          [orgId],
        );
        await query(
          `insert into ${CATEGORIES} (organization_id, name, template_project_id)
           values ($1, 'Easter', $2)`,
          [orgId, projectId],
        );

        expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
        expect(cloudEaster()?.template_project_id ?? null).toBeNull();
        // Not sent again while its project is still missing on the cloud
        expect(await sync()).toMatchObject({ pushed: 0 });

        // Project sync puts it on the cloud
        await query(
          `update app_public.projects
           set cloud_project_id = $2, cloud_connection_id = $3 where id = $1`,
          [projectId, CLOUD_PROJECT_ID, connection.id],
        );
        expect(await sync()).toMatchObject({ pushed: 1 });
        expect(cloudEaster()).toMatchObject({
          template_project_id: CLOUD_PROJECT_ID,
        });
        expect(await sync()).toMatchObject({ pulled: 0, pushed: 0 });
        expect(await templates()).toEqual([
          { name: "Easter", template_project_id: projectId },
        ]);
      });
    });
  });

  describe("references to projects and media", () => {
    const CLOUD_PROJECT_ID = "c2000000-0000-4000-8000-000000000001";
    const LINK_ID = "11000000-0000-4000-8000-000000000001";
    const MEDIA_ID = "33000000-0000-4000-8000-000000000001";

    /** A project here, as project sync leaves one it pulled from the cloud. */
    const pulledProject = async () =>
      (
        await query(
          `insert into app_public.projects
             (organization_id, slug, name, cloud_project_id, cloud_connection_id)
           values ($1, 'easter', 'Easter', $2, $3) returning id`,
          [orgId, CLOUD_PROJECT_ID, connection.id],
        )
      )[0].id as string;

    const cloudLink = (updatedAt = "2026-01-01T00:00:00+00:00"): Row => ({
      id: LINK_ID,
      organization_id: CLOUD_ORG_ID,
      project_id: CLOUD_PROJECT_ID,
      scene_id: "scene",
      plugin_id: "plugin",
      token: `token-${LINK_ID}`,
      label: null,
      max_attempts: null,
      attempt_count: 0,
      expires_at: null,
      is_active: true,
      created_by_user_id: null,
      created_at: "2026-01-01T00:00:00+00:00",
      updated_at: updatedAt,
    });

    const localLinks = () =>
      query(
        `select id, project_id from ${UPLOAD_LINKS} where organization_id = $1`,
        [orgId],
      );

    it("pulls a row under the local id of the project it names", async () => {
      const projectId = await pulledProject();
      fake.tables.set(UPLOAD_LINKS, [cloudLink()]);

      expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
      expect(await localLinks()).toEqual([
        { id: LINK_ID, project_id: projectId },
      ]);

      // Translated the same way when compared, so nothing moves again.
      expect(await sync()).toMatchObject({ pulled: 0, pushed: 0 });
    });

    it("leaves a row whose project is not here yet for a later sync", async () => {
      fake.tables.set(UPLOAD_LINKS, [cloudLink()]);

      expect(await sync()).toMatchObject({ pulled: 0, failedTables: 0 });
      expect(await localLinks()).toEqual([]);

      const projectId = await pulledProject();
      expect(await sync()).toMatchObject({ pulled: 1 });
      expect(await localLinks()).toEqual([
        { id: LINK_ID, project_id: projectId },
      ]);
    });

    it("pushes a row under the cloud id of the project it names", async () => {
      const projectId = await pulledProject();
      await query(
        `insert into ${UPLOAD_LINKS}
           (id, organization_id, project_id, scene_id, plugin_id, token)
         values ($1, $2, $3, 'scene', 'plugin', 'token-local')`,
        [LINK_ID, orgId, projectId],
      );

      expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
      expect(fake.tables.get(UPLOAD_LINKS)).toMatchObject([
        { id: LINK_ID, project_id: CLOUD_PROJECT_ID },
      ]);
    });

    it("holds back a row whose project is not on the cloud yet, without deleting it", async () => {
      const [{ id: projectId }] = await query(
        `insert into app_public.projects (organization_id, slug, name)
         values ($1, 'offline', 'Offline') returning id`,
        [orgId],
      );
      await query(
        `insert into ${UPLOAD_LINKS}
           (id, organization_id, project_id, scene_id, plugin_id, token)
         values ($1, $2, $3, 'scene', 'plugin', 'token-offline')`,
        [LINK_ID, orgId, projectId],
      );

      expect(await sync()).toMatchObject({ pushed: 0, deletedLocally: 0 });
      expect(fake.pushed.get(UPLOAD_LINKS)).toBeUndefined();
      expect(await localLinks()).toHaveLength(1);

      // Project sync creates it on the cloud under the same id.
      await query(
        `update app_public.projects
         set cloud_project_id = id, cloud_connection_id = $2 where id = $1`,
        [projectId, connection.id],
      );
      expect(await sync()).toMatchObject({ pushed: 1 });
      expect(fake.tables.get(UPLOAD_LINKS)).toMatchObject([
        { id: LINK_ID, project_id: projectId },
      ]);
    });

    it("leaves an upload whose media is not here yet for a later sync", async () => {
      await pulledProject();
      fake.tables.set(UPLOAD_LINKS, [cloudLink()]);
      fake.tables.set(UPLOADS, [
        {
          id: "22000000-0000-4000-8000-000000000001",
          organization_id: CLOUD_ORG_ID,
          upload_link_id: LINK_ID,
          media_id: MEDIA_ID,
          original_name: "slides.pdf",
          uploader_name: "Sam",
          import_id: null,
          thumbnail_media_names: null,
          replaced_at: null,
          created_at: "2026-01-01T00:00:00+00:00",
          updated_at: "2026-01-01T00:00:00+00:00",
        },
      ]);

      await sync();
      const uploads = () =>
        query(`select id from ${UPLOADS} where organization_id = $1`, [orgId]);
      expect(await uploads()).toEqual([]);

      // The media job brings it over under the same id.
      await query(
        `insert into app_public.medias
           (id, media_name, file_offset, organization_id)
         values ($1, 'slides.pdf', 0, $2)`,
        [MEDIA_ID, orgId],
      );
      await sync();
      expect(await uploads()).toHaveLength(1);
    });

    it("pulls again an update skipped because its media is not here yet", async () => {
      await pulledProject();
      const upload = (mediaId: string | null, updatedAt: string): Row => ({
        id: "22000000-0000-4000-8000-000000000002",
        organization_id: CLOUD_ORG_ID,
        upload_link_id: LINK_ID,
        media_id: mediaId,
        original_name: "slides.pdf",
        uploader_name: "Sam",
        import_id: null,
        thumbnail_media_names: null,
        replaced_at: null,
        created_at: "2026-01-01T00:00:00+00:00",
        updated_at: updatedAt,
      });
      fake.tables.set(UPLOAD_LINKS, [cloudLink()]);
      fake.tables.set(UPLOADS, [upload(null, "2026-01-01T00:00:00+00:00")]);
      await sync();

      fake.tables.set(UPLOADS, [upload(MEDIA_ID, "2026-01-02T00:00:00+00:00")]);
      await sync();
      const mediaHere = () =>
        query(`select media_id from ${UPLOADS} where organization_id = $1`, [
          orgId,
        ]);
      expect(await mediaHere()).toEqual([{ media_id: null }]);

      await query(
        `insert into app_public.medias
           (id, media_name, file_offset, organization_id)
         values ($1, 'slides.pdf', 0, $2)`,
        [MEDIA_ID, orgId],
      );
      await sync();
      expect(await mediaHere()).toEqual([{ media_id: MEDIA_ID }]);
    });
  });
});

describe("screens", () => {
  const SCREENS = "app_public.screens";
  const PROJECT_A = "c2000000-0000-4000-8000-00000000000a";
  const PROJECT_B = "c2000000-0000-4000-8000-00000000000b";

  /** Projects here, as project sync leaves ones it pulled from the cloud. */
  const pulledProjects = async () => {
    const ids: Record<string, string> = {};
    for (const [slug, cloudId] of [
      ["a", PROJECT_A],
      ["b", PROJECT_B],
    ] as const) {
      const [{ id }] = await query(
        `insert into app_public.projects
           (organization_id, slug, name, cloud_project_id, cloud_connection_id)
         values ($1, $2, $5, $3, $4) returning id`,
        [orgId, slug, cloudId, connection.id, slug.toUpperCase()],
      );
      ids[cloudId] = id;
    }
    return ids;
  };

  const cloudScreen = (
    projectId: string | null,
    updatedAt = "2026-01-01T00:00:00+00:00",
  ): Row => ({
    id: "5c000000-0000-4000-8000-000000000001",
    organization_id: CLOUD_ORG_ID,
    name: "Main hall",
    slug: "main-hall",
    current_project_id: projectId,
    current_renderer_id: "1",
    code: "ZZZZ",
    idle_policy: "do_nothing",
    created_at: "2026-01-01T00:00:00+00:00",
    updated_at: updatedAt,
  });

  const localScreens = () =>
    query(
      `select id, slug, name, current_project_id, code
       from ${SCREENS} where organization_id = $1`,
      [orgId],
    );

  it("pulls a screen with its assignment and code, keeping its own id", async () => {
    const local = await pulledProjects();
    fake.tables.set(SCREENS, [cloudScreen(PROJECT_A)]);

    expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
    const [screen] = await localScreens();
    expect(screen).toMatchObject({
      slug: "main-hall",
      current_project_id: local[PROJECT_A],
    });
    expect(screen.id).not.toBe("5c000000-0000-4000-8000-000000000001");
    expect(screen.code).toBe("ZZZZ");

    expect(await sync()).toMatchObject({ pulled: 0, pushed: 0 });
  });

  it("follows a reassignment made on the cloud", async () => {
    const local = await pulledProjects();
    fake.tables.set(SCREENS, [cloudScreen(PROJECT_A)]);
    await sync();

    fake.tables.set(SCREENS, [
      cloudScreen(PROJECT_B, "2026-01-02T00:00:00+00:00"),
    ]);
    expect(await sync()).toMatchObject({ pulled: 1 });
    expect(await localScreens()).toMatchObject([
      { current_project_id: local[PROJECT_B] },
    ]);
  });

  it("pushes a reassignment made here under the cloud's project id, with its output", async () => {
    const local = await pulledProjects();
    fake.tables.set(SCREENS, [cloudScreen(PROJECT_A)]);
    await sync();

    await query(
      `update ${SCREENS}
       set current_project_id = $2, current_renderer_id = '2'
       where organization_id = $1`,
      [orgId, local[PROJECT_B]],
    );
    expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
    expect(fake.tables.get(SCREENS)).toMatchObject([
      {
        slug: "main-hall",
        current_project_id: PROJECT_B,
        current_renderer_id: "2",
      },
    ]);
  });

  it("creates a screen made here on the cloud, with its code", async () => {
    const [{ code }] = await query(
      `insert into ${SCREENS} (organization_id, name, slug)
       values ($1, 'Foyer', 'foyer') returning code::text`,
      [orgId],
    );
    expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
    expect(fake.tables.get(SCREENS)).toMatchObject([
      { slug: "foyer", name: "Foyer", current_project_id: null, code },
    ]);
  });

  it("keeps a screen's own code when the cloud's is taken here", async () => {
    const [{ id: otherOrg }] = await query(
      `insert into app_public.organizations (slug, name)
       values ($1, 'Other') returning id`,
      [`${ORG_PREFIX}-other-${Date.now()}`],
    );
    const [{ code: taken }] = await query(
      `insert into ${SCREENS} (organization_id, name, slug)
       values ($1, 'Taken', 'taken') returning code::text`,
      [otherOrg],
    );
    fake.tables.set(SCREENS, [{ ...cloudScreen(null), code: taken }]);

    expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
    const [screen] = await localScreens();
    expect(screen.code).not.toBe(taken);
    expect(await sync()).toMatchObject({ pulled: 0, pushed: 0 });
  });
});

describe("organization outputs", () => {
  const OUTPUTS = "app_public.organization_outputs";
  const STAGE = "0e000000-0000-4000-8000-000000000001";

  const cloudOutput = (
    name: string,
    updatedAt = "2026-01-01T00:00:00+00:00",
    deletedAt: string | null = null,
  ): Row => ({
    organization_id: CLOUD_ORG_ID,
    key: STAGE,
    output: { name, layout: {} },
    deleted_at: deletedAt,
    created_at: "2026-01-01T00:00:00+00:00",
    updated_at: updatedAt,
  });

  const localOutputs = () =>
    query(
      `select key, output->>'name' as name, deleted_at is not null as deleted
       from ${OUTPUTS} where organization_id = $1`,
      [orgId],
    );

  it("pulls an output under the same key, then its deletion", async () => {
    fake.tables.set(OUTPUTS, [cloudOutput("Stage")]);
    expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
    // Screens and project docs refer to it by key on both sides
    expect(await localOutputs()).toEqual([
      { key: STAGE, name: "Stage", deleted: false },
    ]);

    fake.tables.set(OUTPUTS, [
      cloudOutput(
        "Stage",
        "2026-01-02T00:00:00+00:00",
        "2026-01-02T00:00:00+00:00",
      ),
    ]);
    expect(await sync()).toMatchObject({ pulled: 1 });
    expect(await localOutputs()).toEqual([
      { key: STAGE, name: "Stage", deleted: true },
    ]);
  });

  it("keeps a Main that differs here as a copy, taking the cloud's", async () => {
    await query(
      `insert into ${OUTPUTS} (organization_id, key, output)
       values ($1, '1', '{"name": "Main", "layout": {"here": true}}')`,
      [orgId],
    );
    fake.tables.set(OUTPUTS, [
      {
        ...cloudOutput("Main"),
        key: "1",
        output: { name: "Main", layout: {} },
      },
    ]);
    expect(await sync()).toMatchObject({ conflicts: 1, pushRejected: 0 });

    const rows = await query(
      `select key, output from ${OUTPUTS} where organization_id = $1 order by key = '1' desc`,
      [orgId],
    );
    expect(rows).toMatchObject([
      { key: "1", output: { name: "Main", layout: {} } },
      { output: { name: "Main (conflicted copy)", layout: { here: true } } },
    ]);
    expect(rows[1].key).toMatch(/^[0-9a-f-]{36}$/);
    // The copy goes up as a new output
    expect(fake.tables.get(OUTPUTS)).toHaveLength(2);
  });

  it("pushes an output made here", async () => {
    await query(
      `insert into ${OUTPUTS} (organization_id, key, output)
       values ($1, $2, '{"name": "Lobby", "layout": {}}')`,
      [orgId, STAGE],
    );
    expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
    expect(fake.tables.get(OUTPUTS)).toMatchObject([
      { key: STAGE, output: { name: "Lobby" }, deleted_at: null },
    ]);
  });
});

describe("capture_takes", () => {
  const TAKES = "app_public.capture_takes";
  const TAKE_ID = "7a4e0000-0000-4000-8000-000000000001";
  const CLOUD_PROJECT = "c2000000-0000-4000-8000-000000000001";

  const cloudTake = (stoppedAt: string | null, updatedAt: string): Row => ({
    id: TAKE_ID,
    organization_id: CLOUD_ORG_ID,
    project_id: CLOUD_PROJECT,
    started_by: CLOUD_USER_ID,
    started_at: "2026-01-04T09:45:00+00:00",
    stops_at: "2026-01-04T11:30:00+00:00",
    stopped_by: null,
    stopped_at: stoppedAt,
    cancelled_by: null,
    cancelled_at: null,
    is_planned: false,
    created_at: "2026-01-04T09:45:00+00:00",
    updated_at: updatedAt,
  });

  let projectId: string;
  beforeEach(async () => {
    [{ id: projectId }] = await query(
      `insert into app_public.projects
         (organization_id, slug, name, cloud_project_id, cloud_connection_id)
       values ($1, 'sunday', 'Sunday', $2, $3) returning id`,
      [orgId, CLOUD_PROJECT, connection.id],
    );
  });

  const localTakes = () =>
    query(
      `select id, project_id, started_by, stopped_at from ${TAKES}
        where organization_id = $1`,
      [orgId],
    );

  it("syncs, letting the cloud win a conflict", async () => {
    const { tables } = await introspectCloudSyncTables(pool);
    expect(
      tables.find((t) => `${t.schema}.${t.table}` === TAKES),
    ).toMatchObject({ conflict: "cloudWins", projectColumns: ["project_id"] });
  });

  it("pulls a recording into the project it maps to", async () => {
    fake.tables.set(TAKES, [cloudTake(null, "2026-01-04T09:45:00+00:00")]);

    expect(await sync()).toMatchObject({ pulled: 1, failedTables: 0 });
    expect(await localTakes()).toEqual([
      {
        id: TAKE_ID,
        project_id: projectId,
        started_by: null,
        stopped_at: null,
      },
    ]);
  });

  it("pushes a Stop pressed here", async () => {
    fake.tables.set(TAKES, [cloudTake(null, "2026-01-04T09:45:00+00:00")]);
    await sync();
    await query(`update ${TAKES} set stopped_at = now() where id = $1`, [
      TAKE_ID,
    ]);

    expect(await sync()).toMatchObject({ pushed: 1, pushRejected: 0 });
    expect(fake.tables.get(TAKES)![0]!.stopped_at).not.toBeNull();
  });

  it("syncs saved mixes after their recording", async () => {
    const MIXES = "app_public.capture_mixes";
    const { tables } = await introspectCloudSyncTables(pool);
    const mixes = tables.find((t) => `${t.schema}.${t.table}` === MIXES);
    expect(mixes).toMatchObject({
      conflict: "copy",
      copyLabelColumn: "name",
      userColumns: ["created_by"],
    });
    expect(
      mixes!.pluginReferences.map((r) => `${r.column}>${r.table}`),
    ).toEqual(["take_id>capture_takes"]);
    const order = tables.map((t) => t.table);
    expect(order.indexOf("capture_mixes")).toBeGreaterThan(
      order.indexOf("capture_takes"),
    );

    const MIX_ID = "7a4e0000-0000-4000-8000-0000000000a1";
    fake.tables.set(TAKES, [cloudTake(null, "2026-01-04T09:45:00+00:00")]);
    fake.tables.set(MIXES, [
      {
        id: MIX_ID,
        organization_id: CLOUD_ORG_ID,
        take_id: TAKE_ID,
        name: "Band up",
        mix: { version: 1, audio: { channels: {} } },
        made_default_at: "2026-01-04T12:00:00+00:00",
        created_by: CLOUD_USER_ID,
        created_at: "2026-01-04T12:00:00+00:00",
        updated_at: "2026-01-04T12:00:00+00:00",
      },
    ]);

    expect(await sync()).toMatchObject({ failedTables: 0 });
    expect(
      await query(
        `select take_id, name, created_by, made_default_at is not null as is_default
           from ${MIXES} where id = $1`,
        [MIX_ID],
      ),
    ).toEqual([
      { take_id: TAKE_ID, name: "Band up", created_by: null, is_default: true },
    ]);
  });

  it("keeps one row when both sides started the same automatic recording", async () => {
    await query(
      `insert into ${TAKES} (id, organization_id, project_id, started_at, stops_at)
       values ($1, $2, $3, '2026-01-04T09:45:00+00:00', '2026-01-04T11:30:00+00:00')`,
      [TAKE_ID, orgId, projectId],
    );
    fake.tables.set(TAKES, [
      { ...cloudTake(null, "2026-01-04T09:45:00+00:00"), started_by: null },
    ]);

    expect(await sync()).toMatchObject({ conflicts: 0, failedTables: 0 });
    expect(await localTakes()).toHaveLength(1);
    expect(fake.tables.get(TAKES)).toHaveLength(1);
  });
});

describe("cameras", () => {
  const SOURCES = "app_public.capture_sources";
  const TRACKS = "app_public.capture_tracks";
  const VERSIONS = "app_public.capture_track_versions";
  const TAKES = "app_public.capture_takes";
  const CLOUD_PROJECT = "c2000000-0000-4000-8000-000000000002";
  const TAKE_ID = "7a4e0000-0000-4000-8000-000000000002";
  const SOURCE_ID = "50c00000-0000-4000-8000-000000000001";
  const TRACK_ID = "7ac00000-0000-4000-8000-000000000001";
  const VERSION_ID = "0e500000-0000-4000-8000-000000000001";
  const MEDIA_ID = "0ed10000-0000-4000-8000-000000000001";
  const AT = "2026-01-04T10:00:00+00:00";

  let projectId: string;
  beforeEach(async () => {
    [{ id: projectId }] = await query(
      `insert into app_public.projects
         (organization_id, slug, name, cloud_project_id, cloud_connection_id)
       values ($1, 'sunday-cameras', 'Sunday', $2, $3) returning id`,
      [orgId, CLOUD_PROJECT, connection.id],
    );
  });

  const cloudRows = () => {
    fake.tables.set(TAKES, [
      {
        id: TAKE_ID,
        organization_id: CLOUD_ORG_ID,
        project_id: CLOUD_PROJECT,
        started_by: null,
        started_at: AT,
        stops_at: null,
        stopped_by: null,
        stopped_at: "2026-01-04T11:00:00+00:00",
        cancelled_by: null,
        cancelled_at: null,
        is_planned: false,
        created_at: AT,
        updated_at: AT,
      },
    ]);
    fake.tables.set(SOURCES, [
      {
        id: SOURCE_ID,
        organization_id: CLOUD_ORG_ID,
        project_id: CLOUD_PROJECT,
        device_key: "device-key-1",
        label: "Balcony",
        is_enabled: true,
        created_at: AT,
        updated_at: AT,
      },
    ]);
    fake.tables.set(TRACKS, [
      {
        id: TRACK_ID,
        organization_id: CLOUD_ORG_ID,
        project_id: CLOUD_PROJECT,
        take_id: TAKE_ID,
        source_id: SOURCE_ID,
        mime_type: "video/webm",
        started_at: AT,
        clock_offset_ms: 0,
        ended_at: "2026-01-04T11:00:00+00:00",
        ended_reason: "stopped",
        piece_count: 1800,
        duration_ms: "3600000",
        created_at: AT,
        updated_at: AT,
      },
    ]);
    fake.tables.set(VERSIONS, [
      {
        id: VERSION_ID,
        organization_id: CLOUD_ORG_ID,
        project_id: CLOUD_PROJECT,
        track_id: TRACK_ID,
        media_id: MEDIA_ID,
        pieces_included: 1800,
        is_complete: true,
        created_at: AT,
        updated_at: AT,
      },
    ]);
  };

  it("syncs cameras, their tracks and videos, letting the cloud win", async () => {
    const { tables, rejected } = await introspectCloudSyncTables(pool);
    expect(rejected.filter((r) => r.table.startsWith("capture_"))).toEqual([]);
    const find = (name: string) =>
      tables.find((t) => `${t.schema}.${t.table}` === name);
    expect(find(SOURCES)).toMatchObject({
      conflict: "cloudWins",
      projectColumns: ["project_id"],
    });
    expect(find(TRACKS)).toMatchObject({ conflict: "cloudWins" });
    expect(
      find(TRACKS)!.pluginReferences.map((r) => `${r.column}>${r.table}`),
    ).toEqual(
      expect.arrayContaining([
        "take_id>capture_takes",
        "source_id>capture_sources",
      ]),
    );
    expect(find(VERSIONS)).toMatchObject({ conflict: "cloudWins" });
    // The waveform and Opus copy travel as dependencies of the recording; in
    // column order, which depends on the order migrations ran in
    expect([...find(VERSIONS)!.mediaColumns].sort()).toEqual([
      "media_id",
      "opus_media_id",
      "peaks_media_id",
    ]);
    // Takes and cameras before the tracks that point at them
    const order = tables.map((t) => t.table);
    expect(order.indexOf("capture_tracks")).toBeGreaterThan(
      order.indexOf("capture_sources"),
    );
    expect(order.indexOf("capture_track_versions")).toBeGreaterThan(
      order.indexOf("capture_tracks"),
    );
  });

  it("pulls a camera's video once its media has arrived", async () => {
    cloudRows();
    expect(await sync()).toMatchObject({ failedTables: 0 });
    const [track] = await query(
      `select project_id, take_id, source_id from ${TRACKS} where id = $1`,
      [TRACK_ID],
    );
    expect(track).toEqual({
      project_id: projectId,
      take_id: TAKE_ID,
      source_id: SOURCE_ID,
    });
    // The video's media comes in its own job, after
    expect(
      await query(`select 1 from ${VERSIONS} where id = $1`, [VERSION_ID]),
    ).toHaveLength(0);

    await query(
      `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
       values ($1, 'camera.webm', 0, $2, true)`,
      [MEDIA_ID, orgId],
    );
    expect(await sync()).toMatchObject({ failedTables: 0 });
    expect(
      await query(`select track_id from ${VERSIONS} where id = $1`, [
        VERSION_ID,
      ]),
    ).toEqual([{ track_id: TRACK_ID }]);
    expect(
      await query(`select tags from app_public.medias where id = $1`, [
        MEDIA_ID,
      ]),
    ).toEqual([{ tags: ["recording", "camera"] }]);
  });

  it("pushes a camera recorded here, without its secret or upload progress", async () => {
    cloudRows();
    fake.tables.set(SOURCES, []);
    fake.tables.set(TRACKS, []);
    fake.tables.set(VERSIONS, []);
    await sync();
    const [source] = await query(
      `insert into ${SOURCES} (organization_id, project_id, device_key, label)
       values ($1, $2, 'device-key-2', 'Front') returning id`,
      [orgId, projectId],
    );
    await query(
      `insert into app_private.capture_source_secrets (source_id, secret_hash)
       values ($1, 'hash')`,
      [source.id],
    );
    const trackId = "7ac00000-0000-4000-8000-000000000002";
    await query(
      `insert into ${TRACKS}
         (id, organization_id, project_id, take_id, source_id, mime_type, started_at)
       values ($1, $2, $3, $4, $5, 'video/mp4', now())`,
      [trackId, orgId, projectId, TAKE_ID, source.id],
    );
    await query(
      `insert into app_private.capture_track_uploads (track_id, bytes_recorded)
       values ($1, 1000)`,
      [trackId],
    );

    expect(await sync()).toMatchObject({ pushRejected: 0, failedTables: 0 });
    const pushedSource = fake.tables
      .get(SOURCES)!
      .find((r) => r.id === source.id);
    expect(pushedSource).toMatchObject({
      project_id: CLOUD_PROJECT,
      label: "Front",
    });
    expect(Object.keys(pushedSource!)).not.toContain("secret_hash");
    const pushedTrack = fake.tables.get(TRACKS)!.find((r) => r.id === trackId);
    expect(pushedTrack).toMatchObject({
      project_id: CLOUD_PROJECT,
      take_id: TAKE_ID,
      source_id: source.id,
    });
    expect(Object.keys(pushedTrack!)).not.toContain("bytes_recorded");
  });
});
