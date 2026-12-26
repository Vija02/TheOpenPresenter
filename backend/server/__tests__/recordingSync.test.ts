import { randomBytes } from "crypto";
import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import { parseRecordingPush } from "../../backend-shared/src/cloud/sync/recordings/protocol";
import {
  recordingHeads,
  recordingsAfter,
  storeSyncedRecordings,
} from "../../backend-shared/src/cloud/sync/recordings/store";
import { rebuildDocumentAt } from "../../backend-shared/src/recording/replay";

/** The cloud's half of recording sync: what it serves, and what it stores */

const ORG_PREFIX = "testrecordingsync";

let pool: Pool;
let orgId: string;
let studioProject: string;
let cloudProject: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const createUser = async (username: string, name: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [username, `${username}@b.c`, name],
  );
  return user.id as string;
};

/** Changes to a document, as the recorder would store them */
const record = async (projectId: string, values: string[], userId?: string) => {
  const doc = new Y.Doc();
  const captured: Uint8Array[] = [];
  doc.on("update", (u: Uint8Array) => captured.push(u));
  for (const value of values) doc.getMap().set("slide", value);
  for (const [i, update] of captured.entries()) {
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, author_user_id, author_kind, update)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        projectId,
        new Date(Date.UTC(2026, 11, 6, 9, i)),
        userId ? "connection" : "server",
        userId ?? null,
        userId ? "user" : null,
        Buffer.from(update),
      ],
    );
  }
  return doc;
};

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Recording sync') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: studioProject }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'studio', 'Studio') returning id`,
    [orgId],
  );
  [{ id: cloudProject }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'cloud', 'Cloud') returning id`,
    [orgId],
  );
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `delete from app_public.users where username like 'testrecsync%'`,
  );
});

describe("recordingsAfter", () => {
  it("serves only rows recorded here, named, after the cursors", async () => {
    const alice = await createUser("testrecsync_a", "Alice");
    await record(studioProject, ["1", "2", "3"], alice);
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, origin, source, author_name, update)
       values ($1, now(), 'synced', 'connection', 'From elsewhere', '\\x00')`,
      [studioProject],
    );

    const all = await recordingsAfter(pool, studioProject, {
      update: "0",
      checkpoint: "0",
    });
    expect(all.updates.map((u) => u.authorName)).toEqual([
      "Alice",
      "Alice",
      "Alice",
    ]);
    expect(all.updates.every((u) => u.authorKind === "user")).toBe(true);
    expect(all.more).toBe(false);

    expect(all.cursor.update).not.toBe("0");
    const [{ first }] = await query(
      `select min(id)::text as first from app_private.project_document_updates
        where project_id = $1`,
      [studioProject],
    );
    const rest = await recordingsAfter(pool, studioProject, {
      update: first,
      checkpoint: "0",
    });
    expect(rest.updates).toHaveLength(2);
  });
});

describe("serving the cloud's rows to a studio", () => {
  it("leaves out that studio's own pushes, but moves the cursor past them", async () => {
    const studioA = "00000000-0000-4000-8000-0000000000aa";
    await record(studioProject, ["1", "2"]);
    const fromStudio = await recordingsAfter(pool, studioProject, {
      update: "0",
      checkpoint: "0",
    });
    await storeSyncedRecordings(
      pool,
      cloudProject,
      fromStudio.updates.slice(0, 1),
      [],
      { studio: studioA, userId: await createUser("testrecsync_p", "P") },
    );
    await storeSyncedRecordings(
      pool,
      cloudProject,
      fromStudio.updates.slice(1),
      [],
      {
        studio: "00000000-0000-4000-8000-0000000000bb",
        userId: await createUser("testrecsync_q", "Q"),
      },
    );
    const forA = await recordingsAfter(
      pool,
      cloudProject,
      { update: "0", checkpoint: "0" },
      studioA,
    );
    expect(forA.updates.map((u) => u.uid)).toEqual([
      fromStudio.updates[1]!.uid,
    ]);
    const heads = await recordingHeads(pool, [cloudProject]);
    expect(forA.cursor.update).toBe(heads[cloudProject]!.update);

    const again = await recordingsAfter(
      pool,
      cloudProject,
      { update: forA.cursor.update, checkpoint: "0" },
      studioA,
    );
    expect(again.updates).toEqual([]);
  });

  it("hands out ids in commit order, so a cursor never passes a row being written", async () => {
    const slow = await pool.connect();
    try {
      await slow.query("begin");
      await slow.query(
        `insert into app_private.project_document_updates
           (project_id, created_at, source, update)
         values ($1, now(), 'server', '\\x00')`,
        [cloudProject],
      );
      // Waits for the open insert instead of taking a later id first
      const second = pool.query(
        `insert into app_private.project_document_updates
           (project_id, created_at, source, update)
         values ($1, now(), 'server', '\\x01') returning id`,
        [cloudProject],
      );
      await new Promise((r) => setTimeout(r, 200));
      const seen = await recordingsAfter(
        pool,
        cloudProject,
        { update: "0", checkpoint: "0" },
        null,
      );
      expect(seen.updates).toEqual([]);
      await slow.query("commit");
      await second;
      const after = await recordingsAfter(
        pool,
        cloudProject,
        { update: "0", checkpoint: "0" },
        null,
      );
      expect(after.updates).toHaveLength(2);
    } finally {
      slow.release();
    }
  });
});

describe("pages", () => {
  it("stop at about 12 MB, however few rows that is", async () => {
    for (let i = 0; i < 4; i++) {
      await query(
        `insert into app_private.project_document_updates
           (project_id, created_at, source, update)
         values ($1, now(), 'server', $2)`,
        [studioProject, randomBytes(5_000_000)],
      );
    }
    const first = await recordingsAfter(pool, studioProject, {
      update: "0",
      checkpoint: "0",
    });
    expect(first.updates).toHaveLength(2);
    expect(first.more).toBe(true);
    const rest = await recordingsAfter(pool, studioProject, {
      update: first.cursor.update,
      checkpoint: "0",
    });
    expect(rest.updates).toHaveLength(2);
    expect(rest.more).toBe(false);
  });
});

describe("parseRecordingPush", () => {
  const update = {
    uid: "00000000-0000-4000-8000-0000000000a1",
    at: "2026-12-06T09:00:00Z",
    source: "connection",
    authorName: "A",
    authorKind: "user",
    authorCloudUserId: null,
    update: "AAA=",
  };
  const push = (u: object) => ({
    projectId: "00000000-0000-4000-8000-0000000000b1",
    updates: [{ ...update, ...u }],
    checkpoints: [],
  });

  it("takes a studio's push and turns away anything else", () => {
    expect(parseRecordingPush(push({}))).not.toBeNull();
    for (const bad of [
      { uid: "x" },
      { at: "yesterday" },
      { source: "other" },
      { authorKind: "robot" },
      { authorName: "x".repeat(201) },
      { update: "not base64!" },
      { update: undefined },
    ]) {
      expect(parseRecordingPush(push(bad))).toBeNull();
    }
    expect(parseRecordingPush({ projectId: "x" })).toBeNull();
  });
});

describe("storeSyncedRecordings", () => {
  it("stores the other side's rows once, and they replay", async () => {
    const doc = await record(studioProject, ["1", "2", "3"]);
    await query(
      `insert into app_private.project_document_checkpoints
         (project_id, created_at, reason, state, state_hash)
       values ($1, '2026-12-06T08:00:00Z', 'load', $2, 'h')`,
      [studioProject, Buffer.from(Y.encodeStateAsUpdate(new Y.Doc()))],
    );
    const pulled = await recordingsAfter(pool, studioProject, {
      update: "0",
      checkpoint: "0",
    });

    for (let i = 0; i < 2; i++) {
      await storeSyncedRecordings(
        pool,
        cloudProject,
        pulled.updates,
        pulled.checkpoints,
        null,
      );
    }

    const rows = await query(
      `select origin, author_user_id from app_private.project_document_updates
        where project_id = $1`,
      [cloudProject],
    );
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.origin === "synced")).toBe(true);
    expect(
      await query(
        `select origin from app_private.project_document_checkpoints
          where project_id = $1`,
        [cloudProject],
      ),
    ).toEqual([{ origin: "synced" }]);

    const rebuilt = await rebuildDocumentAt(
      pool,
      cloudProject,
      new Date("2027-01-01"),
    );
    expect(rebuilt.getMap().get("slide")).toBe(doc.getMap().get("slide"));
  });

  it("links the pusher's own account, and keeps other names as text", async () => {
    const studioAccount = await createUser("testrecsync_s", "Studio Owner");
    const [a, b] = [new Y.Doc(), new Y.Doc()].map((d) =>
      Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64"),
    );
    await storeSyncedRecordings(
      pool,
      cloudProject,
      [
        {
          uid: "00000000-0000-4000-8000-0000000000a1",
          at: "2026-12-06T09:00:00Z",
          source: "connection",
          authorName: "Studio Owner (old name)",
          authorKind: "user",
          authorCloudUserId: studioAccount,
          update: a!,
        },
        {
          uid: "00000000-0000-4000-8000-0000000000a2",
          at: "2026-12-06T09:01:00Z",
          source: "connection",
          authorName: "Bob on the studio",
          authorKind: "user",
          authorCloudUserId: null,
          update: b!,
        },
      ],
      [],
      { studio: "00000000-0000-4000-8000-0000000000cc", userId: studioAccount },
    );

    const rows = await query(
      `select author_user_id, author_name, author_kind
         from app_private.project_document_updates
        where project_id = $1 order by created_at`,
      [cloudProject],
    );
    expect(rows).toEqual([
      { author_user_id: studioAccount, author_name: null, author_kind: "user" },
      {
        author_user_id: null,
        author_name: "Bob on the studio",
        author_kind: "user",
      },
    ]);
  });
});
