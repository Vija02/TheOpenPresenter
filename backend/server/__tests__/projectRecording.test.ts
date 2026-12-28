import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import {
  listOrganizationSessions,
  loadReplayWindow,
  rebuildDocumentAt,
} from "../../backend-shared/src/recording/replay";
import { BRIDGE_ORIGIN } from "../src/middleware/cloudDocumentBridge/protocol";
import { isProjectRecorded } from "../src/recording/enabled";
import {
  dismissPastSessions,
  keepPastSessions,
  listPastSessions,
  listReviewSessions,
} from "../src/recording/pastSessions";
import {
  ProjectRecorder,
  authorFromOrigin,
  groupByAuthor,
} from "../src/recording/projectRecorder";
import { adminUserId } from "../src/utils/adminUserId";

const ORG_PREFIX = "testprojectrecording";

let pool: Pool;
let orgId: string;
let projectId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const fromConnection = (context: Record<string, unknown>) => ({
  source: "connection" as const,
  connection: { context },
});

const createUser = async (username: string, name: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [username, `${username}@b.c`, name],
  );
  const [session] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [user.id],
  );
  return { userId: user.id as string, sessionId: session.uuid as string };
};

const updates = () =>
  query(
    `select * from app_private.project_document_updates
      where project_id = $1 order by id`,
    [projectId],
  );

const checkpoints = () =>
  query(
    `select * from app_private.project_document_checkpoints
      where project_id = $1 order by id`,
    [projectId],
  );

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Recording') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  );
});

afterEach(async () => {
  delete process.env.AUTO_LOGIN;
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `delete from app_public.users where username like 'testrecording%' or username = 'autologin'`,
  );
});

describe("authorFromOrigin", () => {
  it("skips changes recorded on the other side of the bridge", () => {
    expect(authorFromOrigin(BRIDGE_ORIGIN)).toBeNull();
    expect(
      authorFromOrigin(fromConnection({ is_cloud_bridge: true })),
    ).toBeNull();
    expect(authorFromOrigin({ source: "redis" })).toBeNull();
  });

  it("tells people from the server", () => {
    expect(
      authorFromOrigin(fromConnection({ session_id: "s", screen_id: null })),
    ).toEqual({ source: "connection", sessionId: "s", screenId: null });
    expect(authorFromOrigin({ source: "local" })).toEqual({
      source: "server",
      sessionId: null,
      screenId: null,
    });
    expect(authorFromOrigin(null)?.source).toBe("server");
  });
});

describe("groupByAuthor", () => {
  it("merges runs by the same author, keeping the order and content", () => {
    const doc = new Y.Doc();
    const captured: Uint8Array[] = [];
    doc.on("update", (u) => captured.push(u));
    const text = doc.getText("t");
    text.insert(0, "a");
    text.insert(1, "b");
    text.insert(2, "c");

    const a = { source: "connection" as const, sessionId: "a", screenId: null };
    const b = { source: "connection" as const, sessionId: "b", screenId: null };
    const at = (n: number) => new Date(1000 + n);
    const grouped = groupByAuthor([
      { update: captured[0]!, createdAt: at(0), author: a },
      { update: captured[1]!, createdAt: at(1), author: a },
      { update: captured[2]!, createdAt: at(2), author: b },
    ]);

    expect(grouped.map((g) => g.author.sessionId)).toEqual(["a", "b"]);
    expect(grouped[0]!.createdAt).toEqual(at(1));

    const rebuilt = new Y.Doc();
    grouped.forEach((g) => Y.applyUpdate(rebuilt, g.update));
    expect(rebuilt.getText("t").toString()).toBe("abc");
  });
});

describe("ProjectRecorder", () => {
  it("records changes with authors and replays them at any moment", async () => {
    const alice = await createUser("testrecording_a", "Alice");
    const recorder = new ProjectRecorder(pool);

    const doc = new Y.Doc();
    const state = doc.getMap<string>();
    state.set("slide", "intro");
    await recorder.startRecording(projectId, doc);

    const beforeSongs = new Date();
    await sleep(20);
    doc.transact(
      () => state.set("slide", "song 1"),
      fromConnection({ session_id: alice.sessionId }),
    );
    await recorder.flushAll();
    await sleep(20);
    const afterSong1 = new Date();
    await sleep(20);
    doc.transact(() => state.set("slide", "song 2"), { source: "local" });
    doc.transact(() => state.set("other", "x"), BRIDGE_ORIGIN);
    await recorder.flushAll();

    const rows = await updates();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      source: "connection",
      author_user_id: alice.userId,
      origin: "local",
    });
    expect(rows[1]).toMatchObject({ source: "server", author_user_id: null });

    const [load] = await checkpoints();
    expect(load.reason).toBe("load");

    const at = async (time: Date) =>
      (await rebuildDocumentAt(pool, projectId, time)).getMap().get("slide");
    expect(await at(beforeSongs)).toBe("intro");
    expect(await at(afterSong1)).toBe("song 1");

    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().get("slide")).toBe("song 2");
    expect(now.getMap().get("other")).toBeUndefined();
  });

  it("merges a burst by one person into one row", async () => {
    const alice = await createUser("testrecording_a", "Alice");
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);

    const text = doc.getText("notes");
    for (const char of "hello") {
      doc.transact(
        () => text.insert(text.length, char),
        fromConnection({ session_id: alice.sessionId }),
      );
    }
    await recorder.flushAll();

    expect(await updates()).toHaveLength(1);
    const rebuilt = await rebuildDocumentAt(pool, projectId, new Date());
    expect(rebuilt.getText("notes").toString()).toBe("hello");
  });

  it("skips the load checkpoint when nothing changed since the last one", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    doc.getMap().set("a", 1);
    await recorder.startRecording(projectId, doc);
    await recorder.flushForUnload(projectId);
    doc.destroy();

    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(doc));
    await recorder.startRecording(projectId, reopened);

    expect(await checkpoints()).toHaveLength(1);
  });

  const reopen = async (recorder: ProjectRecorder, doc: Y.Doc) => {
    const next = new Y.Doc();
    await recorder.flushForUnload(projectId);
    Y.applyUpdate(next, Y.encodeStateAsUpdate(doc));
    doc.destroy();
    await recorder.startRecording(projectId, next);
    return next;
  };

  it("doesn't copy the document when small changes are already in the log", async () => {
    const recorder = new ProjectRecorder(pool);
    let doc = new Y.Doc();
    doc.getMap().set("slides", "x".repeat(200_000));
    await recorder.startRecording(projectId, doc);

    for (let i = 0; i < 5; i++) {
      doc.getMap().set("slide", i);
      doc = await reopen(recorder, doc);
    }

    expect((await checkpoints()).map((c) => c.reason)).toEqual(["load"]);
    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().toJSON()).toEqual(doc.getMap().toJSON());
  });

  it("adds up changes across sessions", async () => {
    const recorder = new ProjectRecorder(pool);
    let doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);

    for (let i = 0; i < 4; i++) {
      doc.getMap().set(`part${i}`, "x".repeat(20_000));
      doc = await reopen(recorder, doc);
    }

    expect((await checkpoints()).map((c) => c.reason)).toEqual([
      "load",
      "unload",
    ]);
  });

  it("copies the document on closing when a change isn't in the log", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);
    doc.transact(() => doc.getMap().set("slide", "cloud"), BRIDGE_ORIGIN);
    await reopen(recorder, doc);

    expect((await checkpoints()).map((c) => c.reason)).toEqual([
      "load",
      "unload",
    ]);
    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().get("slide")).toBe("cloud");
  });

  const flakyPool = () => {
    const state = { failing: false };
    const flaky = {
      query: (text: string, params: unknown[]) =>
        state.failing
          ? Promise.reject(new Error("down"))
          : pool.query(text, params),
    } as unknown as Pool;
    return { state, flaky };
  };

  it("copies the document on closing when writing a change failed", async () => {
    const { state, flaky } = flakyPool();
    const recorder = new ProjectRecorder(flaky);
    const doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);

    state.failing = true;
    doc.getMap().set("slide", "lost");
    await recorder.flushAll();
    state.failing = false;
    await recorder.flushForUnload(projectId);

    expect(await updates()).toHaveLength(0);
    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().get("slide")).toBe("lost");
  });

  it("copies the document on closing when opening it couldn't", async () => {
    const { state, flaky } = flakyPool();
    const recorder = new ProjectRecorder(flaky);
    const doc = new Y.Doc();
    doc.getMap().set("slide", "imported");

    state.failing = true;
    await recorder.startRecording(projectId, doc);
    state.failing = false;
    await recorder.flushForUnload(projectId);

    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().get("slide")).toBe("imported");
  });

  it("copies the document when a newer synced copy would replay without it", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    doc.getMap().set("slide", "local");
    await recorder.startRecording(projectId, doc);
    await sleep(5);
    await query(
      `insert into app_private.project_document_checkpoints
         (project_id, created_at, reason, state, state_hash, origin)
       values ($1, now(), 'load', $2, 'other', 'synced')`,
      [projectId, Buffer.from(Y.encodeStateAsUpdate(new Y.Doc()))],
    );
    await sleep(5);
    await reopen(recorder, doc);

    const now = await rebuildDocumentAt(pool, projectId, new Date());
    expect(now.getMap().get("slide")).toBe("local");
  });

  it("still copies the document when it changed while closed", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);
    doc.getMap().set("slide", "1");
    await recorder.flushForUnload(projectId);

    const changed = new Y.Doc();
    Y.applyUpdate(changed, Y.encodeStateAsUpdate(doc));
    doc.destroy();
    changed.getMap().delete("slide");
    const from = new Date();
    await sleep(5);
    await recorder.startRecording(projectId, changed);

    expect((await checkpoints()).map((c) => c.reason)).toEqual([
      "load",
      "load",
    ]);
    const window = await loadReplayWindow(pool, projectId, from, new Date());
    const replayed = new Y.Doc();
    Y.applyUpdate(replayed, window.checkpoint!.state);
    expect(replayed.getMap().get("slide")).toBe("1");
    window.updates.forEach((u) => Y.applyUpdate(replayed, u.update));
    expect(replayed.getMap().get("slide")).toBeUndefined();
  });

  it("only copies the whole document once changes add up to a real share of it", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    const state = doc.getMap<string>();
    state.set("slides", "x".repeat(200_000));
    await recorder.startRecording(projectId, doc);

    for (let i = 0; i < 200; i++) {
      state.set("slide", String(i));
      await recorder.flushAll();
    }
    expect((await checkpoints()).map((c) => c.reason)).toEqual(["load"]);

    state.set("imported", "y".repeat(150_000));
    await recorder.flushAll();
    expect((await checkpoints()).map((c) => c.reason)).toEqual([
      "load",
      "interval",
    ]);
  });

  it("credits the studio's auto-login user to the cloud account", async () => {
    process.env.AUTO_LOGIN = "1";
    const studio = await createUser("autologin", "Anonymous");
    const cloudUserId = "00000000-0000-4000-8000-000000000001";
    const [{ id: connectionId }] = await query(
      `insert into app_public.cloud_connections
         (organization_id, host, session_cookie, session_cookie_expiry,
          target_organization_slug, cloud_user_id, cloud_user_name)
       values ($1, 'http://cloud.test', 'session=test',
               now() + interval '1 day', 'cloudorg', $2, 'Michael')
       returning id`,
      [orgId, cloudUserId],
    );
    await query(
      `update app_public.projects set cloud_connection_id = $1 where id = $2`,
      [connectionId, projectId],
    );

    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    await recorder.startRecording(projectId, doc);
    doc.transact(
      () => doc.getMap().set("slide", "1"),
      fromConnection({ session_id: studio.sessionId }),
    );
    await recorder.flushAll();

    expect((await updates())[0]).toMatchObject({
      author_user_id: studio.userId,
      author_cloud_user_id: cloudUserId,
      author_name: "Michael",
    });
  });
});

describe("load checkpoint", () => {
  it("holds the document as loaded, dated before edits made while starting", async () => {
    const alice = await createUser("testrecording_a", "Alice");
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    doc.getMap<string>().set("slide", "intro");

    const started = recorder.startRecording(projectId, doc);
    // Edited before the recorder has heard back from the database
    await sleep(5);
    doc.transact(
      () => doc.getMap<string>().set("slide", "song 1"),
      fromConnection({ session_id: alice.sessionId }),
    );
    // Flushed before the start query is back: still written after it
    const flushed = recorder.flushAll();
    await started;
    await flushed;

    const [load] = await checkpoints();
    const [edit] = await updates();
    expect(load.created_at.getTime()).toBeLessThan(edit.created_at.getTime());
    expect(load.upto_update_id).toBeNull();

    const justBeforeEdit = new Date(edit.created_at.getTime() - 1);
    const before = await rebuildDocumentAt(pool, projectId, justBeforeEdit);
    expect(before.getMap().get("slide")).toBe("intro");
    const after = await rebuildDocumentAt(pool, projectId, new Date());
    expect(after.getMap().get("slide")).toBe("song 1");
  });

  it("keeps nothing more from a load that failed", async () => {
    const recorder = new ProjectRecorder(pool);
    const doc = new Y.Doc();
    const started = recorder.startRecording(projectId, doc);
    expect(isProjectRecorded(projectId)).toBe(true);

    recorder.discard(projectId);
    doc.getMap().set("slide", "1");
    await started;
    await recorder.flushAll();

    expect(isProjectRecorded(projectId)).toBe(false);
    expect(await updates()).toHaveLength(0);
  });
});

describe("replay queries", () => {
  const insertUpdate = async (at: string, update: Uint8Array) =>
    query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, update)
       values ($1, $2, 'server', $3)`,
      [projectId, at, Buffer.from(update)],
    );

  const changes = (values: string[]) => {
    const doc = new Y.Doc();
    const captured: Uint8Array[] = [];
    doc.on("update", (u: Uint8Array) => captured.push(u));
    for (const value of values) doc.getMap<string>().set("slide", value);
    return captured;
  };

  it("includes changes made while the project was closed", async () => {
    const [a] = changes(["1"]);
    await insertUpdate("2026-12-06T09:00:00Z", a!);
    const closed = new Y.Doc();
    closed.getMap().set("imported", "deck");
    await query(
      `insert into app_private.project_document_checkpoints
         (project_id, created_at, reason, state, state_hash)
       values ($1, '2026-12-06T09:10:00Z', 'load', $2, 'x')`,
      [projectId, Buffer.from(Y.encodeStateAsUpdate(closed))],
    );

    const window = await loadReplayWindow(
      pool,
      projectId,
      new Date("2026-12-06T09:00:00Z"),
      new Date("2026-12-06T09:20:00Z"),
    );
    expect(window.updates.map((u) => u.source)).toEqual([
      "server",
      "checkpoint",
    ]);
    const doc = new Y.Doc();
    for (const { update } of window.updates) Y.applyUpdate(doc, update);
    expect(doc.getMap().get("slide")).toBe("1");
    expect(doc.getMap().get("imported")).toBe("deck");
  });

  it("shows a reopen just before the session as its first change", async () => {
    const insertCheckpoint = (at: string, reason: string, doc: Y.Doc) =>
      query(
        `insert into app_private.project_document_checkpoints
           (project_id, created_at, reason, state, state_hash)
         values ($1, $2, $3, $4, $5)`,
        [projectId, at, reason, Buffer.from(Y.encodeStateAsUpdate(doc)), at],
      );
    const doc = new Y.Doc();
    doc.getMap().set("slide", "1");
    await insertCheckpoint("2026-12-06T08:00:00Z", "unload", doc);
    // Imported while closed, then reopened
    doc.getMap().set("imported", "deck");
    await insertCheckpoint("2026-12-06T09:59:00Z", "load", doc);
    const [edit] = changes(["2"]);
    await insertUpdate("2026-12-06T10:00:00Z", edit!);

    const window = await loadReplayWindow(
      pool,
      projectId,
      new Date("2026-12-06T10:00:00Z"),
      new Date("2026-12-06T10:00:00Z"),
    );
    expect(window.updates.map((u) => u.source)).toEqual([
      "checkpoint",
      "server",
    ]);
    const start = new Y.Doc();
    Y.applyUpdate(start, window.checkpoint!.state);
    expect(start.getMap().get("imported")).toBeUndefined();
  });

  it("lists the recordings people started, with who took part", async () => {
    const alice = await createUser("testrecording_a", "Alice");
    const [a, b, c] = changes(["1", "2", "3"]);
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, author_user_id, update)
       values ($1, '2026-12-06T09:00:00Z', 'connection', $2, $3),
              ($1, '2026-12-06T09:05:00Z', 'server', null, $4),
              ($1, '2026-12-06T11:00:00Z', 'connection', $2, $5)`,
      [
        projectId,
        alice.userId,
        Buffer.from(a!),
        Buffer.from(b!),
        Buffer.from(c!),
      ],
    );
    const [{ organization_id }] = await query(
      `select organization_id from app_public.projects where id = $1`,
      [projectId],
    );

    // Changes alone aren't a recording
    expect(await listOrganizationSessions(pool, organization_id, 10)).toEqual(
      [],
    );

    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stopped_at)
       values ($1, $2, '2026-12-06T08:55:00Z', '2026-12-06T09:30:00Z')`,
      [organization_id, projectId],
    );
    const sessions = await listOrganizationSessions(pool, organization_id, 10);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      projectId,
      projectName: "P",
      changes: 2,
      authors: ["Alice"],
      inProgress: false,
    });
    expect(sessions[0]!.startedAt.toISOString()).toBe(
      "2026-12-06T08:55:00.000Z",
    );
    expect(sessions[0]!.endedAt.toISOString()).toBe("2026-12-06T09:30:00.000Z");

    // Ended at its planned stop; planned ahead or removed isn't a recording
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stops_at, cancelled_at, is_planned)
       values ($1, $2, '2026-12-06T10:55:00Z', '2026-12-06T11:30:00Z', null, true),
              ($1, $2, now() + interval '1 day', now() + interval '2 days', null, true),
              ($1, $2, '2026-12-06T12:00:00Z', '2026-12-06T13:00:00Z', now(), true)`,
      [organization_id, projectId],
    );
    const withPlanned = await listOrganizationSessions(
      pool,
      organization_id,
      10,
    );
    expect(withPlanned).toHaveLength(2);
    expect(withPlanned[0]).toMatchObject({ changes: 1, inProgress: false });
    expect(withPlanned[0]!.endedAt.toISOString()).toBe(
      "2026-12-06T11:30:00.000Z",
    );
  });

  it("shows a reopen only in the session that follows it", async () => {
    const insertCheckpoint = (at: string, reason: string, doc: Y.Doc) =>
      query(
        `insert into app_private.project_document_checkpoints
           (project_id, created_at, reason, state, state_hash)
         values ($1, $2, $3, $4, $5)`,
        [projectId, at, reason, Buffer.from(Y.encodeStateAsUpdate(doc)), at],
      );
    const doc = new Y.Doc();
    doc.getMap().set("slide", "1");
    await insertCheckpoint("2026-12-06T07:00:00Z", "unload", doc);
    doc.getMap().set("imported", "deck");
    await insertCheckpoint("2026-12-06T08:00:00Z", "load", doc);
    const [first, later] = changes(["2", "3"]);
    await insertUpdate("2026-12-06T08:05:00Z", first!);
    await insertUpdate("2026-12-06T09:30:00Z", later!);

    const window = await loadReplayWindow(
      pool,
      projectId,
      new Date("2026-12-06T09:30:00Z"),
      new Date("2026-12-06T09:30:00Z"),
    );
    expect(window.updates.map((u) => u.source)).toEqual(["server"]);
    const start = new Y.Doc();
    Y.applyUpdate(start, window.checkpoint!.state);
    expect(start.getMap().get("imported")).toBe("deck");
  });

  it.each([
    ["local", ["checkpoint", "server"]],
    // The other side opening it says nothing about what was missed here
    ["synced", ["server"]],
  ])(
    "shows a reopen from a %s load checkpoint as %j",
    async (origin, sources) => {
      const insertCheckpoint = (
        at: string,
        reason: string,
        doc: Y.Doc,
        o = "local",
      ) =>
        query(
          `insert into app_private.project_document_checkpoints
           (project_id, created_at, reason, state, state_hash, origin)
         values ($1, $2, $3, $4, $5, $6)`,
          [
            projectId,
            at,
            reason,
            Buffer.from(Y.encodeStateAsUpdate(doc)),
            at,
            o,
          ],
        );
      const doc = new Y.Doc();
      doc.getMap().set("slide", "1");
      await insertCheckpoint("2026-12-06T07:00:00Z", "unload", doc);
      doc.getMap().set("imported", "deck");
      await insertCheckpoint("2026-12-06T08:00:00Z", "load", doc, origin);
      const [first] = changes(["2"]);
      await insertUpdate("2026-12-06T08:05:00Z", first!);

      const window = await loadReplayWindow(
        pool,
        projectId,
        new Date("2026-12-06T08:05:00Z"),
        new Date("2026-12-06T08:05:00Z"),
      );
      expect(window.updates.map((u) => u.source)).toEqual(sources);
    },
  );

  it("names people, deleted ones included, and leaves the server unnamed", async () => {
    const alice = await createUser("testrecording_a", "Alice");
    const bob = await createUser("testrecording_b", "Bob");
    const [a, b, c] = changes(["1", "2", "3"]);
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, author_user_id, author_kind, update)
       values ($1, '2026-12-06T09:00:00Z', 'connection', $2, 'user', $4),
              ($1, '2026-12-06T09:01:00Z', 'connection', $3, 'user', $5),
              ($1, '2026-12-06T09:02:00Z', 'server', null, null, $6)`,
      [
        projectId,
        alice.userId,
        bob.userId,
        Buffer.from(a!),
        Buffer.from(b!),
        Buffer.from(c!),
      ],
    );
    await query(`delete from app_public.users where id = $1`, [bob.userId]);

    const window = await loadReplayWindow(
      pool,
      projectId,
      new Date("2026-12-06T09:00:00Z"),
      new Date("2026-12-06T09:05:00Z"),
    );
    expect(window.updates.map((u) => u.author)).toEqual([
      "Alice",
      "(Deleted user)",
      null,
    ]);
  });

  it("returns what's needed to rebuild at the start and play to the end", async () => {
    const [a, b, c] = changes(["1", "2", "3"]);
    await insertUpdate("2026-12-06T09:00:00Z", a!);
    await insertUpdate("2026-12-06T09:05:00Z", b!);
    await insertUpdate("2026-12-06T09:10:00Z", c!);

    const window = await loadReplayWindow(
      pool,
      projectId,
      new Date("2026-12-06T09:05:00Z"),
      new Date("2026-12-06T09:07:00Z"),
    );
    // Before the start arrives as one state; the first change plays; 09:10 is past the end
    expect(window.updates.map((u) => u.at.toISOString())).toEqual([
      "2026-12-06T09:05:00.000Z",
    ]);
    expect(window.truncated).toBe(false);

    const doc = new Y.Doc();
    Y.applyUpdate(doc, window.checkpoint!.state);
    expect(doc.getMap().get("slide")).toBe("1");
    Y.applyUpdate(doc, window.updates[0]!.update);
    expect(doc.getMap().get("slide")).toBe("2");
  });
});

describe("past sessions", () => {
  const START = Date.parse("2026-12-06T10:00:00Z");
  const at = (minutes: number) => new Date(START + minutes * 60_000);

  const guess = async (from: number, to: number, presented = true) => {
    const [{ id }] = await query(
      `insert into app_private.past_session_guesses
         (project_id, active_from, active_to, changes, started_at, ended_at)
       values ($1, $2, $3, 10, $4, $5) returning id`,
      [
        projectId,
        at(from),
        at(to),
        presented ? at(from) : null,
        presented ? at(to) : null,
      ],
    );
    return id as string;
  };

  it("lists the guesses newest first, and keeps them once", async () => {
    const morning = await guess(0, 60);
    const evening = await guess(480, 540);
    await guess(1000, 1060, false);

    const found = await listPastSessions(pool, orgId, 10);
    expect(found).toEqual([
      { id: evening, projectName: "P", startedAt: at(480), endedAt: at(540) },
      { id: morning, projectName: "P", startedAt: at(0), endedAt: at(60) },
    ]);

    const user = await createUser("testrecording_a", "Alice");
    const keep = () => keepPastSessions(pool, orgId, user.userId, [morning]);
    expect((await Promise.all([keep(), keep()])).sort()).toEqual([0, 1]);

    expect((await listPastSessions(pool, orgId, 10)).map((s) => s.id)).toEqual([
      evening,
    ]);
    const sessions = await listOrganizationSessions(pool, orgId, 10);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      startedAt: at(0),
      endedAt: at(60),
      inProgress: false,
    });
  });

  it("leaves out ones already recorded", async () => {
    await guess(0, 60);
    const user = await createUser("testrecording_a", "Alice");
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_by, started_at, stopped_by, stopped_at)
       values ($1, $2, $3, $4, $3, $5)`,
      [orgId, projectId, user.userId, at(30), at(90)],
    );
    expect(await listPastSessions(pool, orgId, 10)).toEqual([]);
  });

  it("still lists when a recording's times are the wrong way round", async () => {
    const id = await guess(0, 60);
    const user = await createUser("testrecording_a", "Alice");
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_by, started_at, stopped_by, stopped_at)
       values ($1, $2, $3, $4, $3, $5)`,
      [orgId, projectId, user.userId, at(300), at(200)],
    );
    expect((await listPastSessions(pool, orgId, 10)).map((s) => s.id)).toEqual([
      id,
    ]);
  });

  it("doesn't list dismissed ones", async () => {
    const id = await guess(0, 60);
    const [other] = await query(
      `insert into app_public.organizations (slug, name)
       values ($1, 'Other') returning id`,
      [`${ORG_PREFIX}-other-${Date.now()}`],
    );
    await dismissPastSessions(pool, other.id, [id]);
    expect(await listPastSessions(pool, orgId, 10)).toHaveLength(1);
    await dismissPastSessions(pool, orgId, [id]);
    expect(await listPastSessions(pool, orgId, 10)).toEqual([]);
  });

  it("lists what became of each one for admins", async () => {
    const suggested = await guess(0, 60);
    const added = await guess(200, 260);
    const recorded = await guess(400, 460);
    const dismissed = await guess(600, 660);
    const notPresented = await guess(800, 860, false);
    const user = await createUser("testrecording_a", "Alice");
    await keepPastSessions(pool, orgId, user.userId, [added]);
    await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_by, started_at, stopped_by, stopped_at)
       values ($1, $2, $3, $4, $3, $5)`,
      [orgId, projectId, user.userId, at(430), at(490)],
    );
    await dismissPastSessions(pool, orgId, [dismissed]);

    const all = await listReviewSessions(pool, { limit: 1000 });
    expect(
      all
        .filter((s) => s.organizationId === orgId)
        .map((s) => [s.id, s.status]),
    ).toEqual([
      [dismissed, "dismissed"],
      [recorded, "recorded"],
      [added, "added"],
      [suggested, "suggested"],
    ]);

    const one = (id: string) => listReviewSessions(pool, { id, limit: 1 });
    expect(await one(added)).toMatchObject([{ id: added, projectId }]);
    expect(await one(notPresented)).toEqual([]);
  });

  it("only takes an admin's session as an admin", async () => {
    const user = await createUser("testrecording_a", "Alice");
    expect(await adminUserId(pool, user.sessionId)).toBe(null);
    expect(await adminUserId(pool, undefined)).toBe(null);
    await query(`update app_public.users set is_admin = true where id = $1`, [
      user.userId,
    ]);
    expect(await adminUserId(pool, user.sessionId)).toBe(user.userId);
  });

  it("doesn't add another organization's", async () => {
    const id = await guess(0, 60);
    const user = await createUser("testrecording_a", "Alice");
    const [other] = await query(
      `insert into app_public.organizations (slug, name)
       values ($1, 'Other') returning id`,
      [`${ORG_PREFIX}-other-${Date.now()}`],
    );
    expect(await listPastSessions(pool, other.id, 10)).toEqual([]);
    expect(await keepPastSessions(pool, other.id, user.userId, [id])).toBe(0);
  });
});
