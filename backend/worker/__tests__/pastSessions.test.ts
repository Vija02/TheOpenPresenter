import { Pool, PoolClient } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import {
  guessPastSessions,
  queuePastSessionGuesses,
} from "../../backend-shared/src/recording/pastSessions";

const ORG_PREFIX = "testpastsessions";
const MINUTE = 60_000;

let pool: Pool;
let orgId: string;
let projectId: string;
let start: number;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const at = (minutes: number) => new Date(start + minutes * MINUTE);

/** Rolled back, so no jobs are left behind */
const queued = async (): Promise<string[]> => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await queuePastSessionGuesses(client);
    const { rows } = await client.query(
      `select payload->>'projectId' as id
         from graphile_worker._private_jobs
        where key = 'past_sessions:' || $1::text`,
      [projectId],
    );
    return rows.map((r) => r.id);
  } finally {
    await client.query("rollback");
    client.release();
  }
};

const guess = async () => {
  const client: PoolClient = await pool.connect();
  try {
    await guessPastSessions(client, projectId);
  } finally {
    client.release();
  }
};

const guesses = () =>
  query(
    `select id, started_at, ended_at from app_private.past_session_guesses
      where project_id = $1 order by active_from`,
    [projectId],
  );

const times = async () =>
  (await guesses()).map((g) => [g.started_at, g.ended_at]);

let doc: Y.Doc;

const present = async (
  minutes: number[],
  { top = "renderer", origin = "local" } = {},
) => {
  for (const minute of minutes) {
    let update: Uint8Array;
    const keep = (u: Uint8Array) => (update = u);
    doc.on("update", keep);
    (doc.getMap().get(top) as Y.Map<unknown>).set("slide", minute);
    doc.off("update", keep);
    await query(
      `insert into app_private.project_document_updates
         (project_id, created_at, source, origin, update)
       values ($1, $2, 'connection', $3, $4)`,
      [projectId, at(minute), origin, Buffer.from(update!)],
    );
  }
};

const screenOn = (from: number, to: number, isPreview = false) =>
  query(
    `insert into app_private.renderer_sessions
       (organization_id, project_id, started_at, last_seen_at, ended_at, is_preview)
     values ($1, $2, $3, $4, $4, $5)`,
    [orgId, projectId, at(from), at(to), isPreview],
  );

const everyFive = Array.from({ length: 13 }, (_, i) => i * 5);

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  start = Math.floor(Date.now() / MINUTE) * MINUTE - 2 * 24 * 60 * MINUTE;
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Past') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  );
  doc = new Y.Doc();
  doc.getMap().set("renderer", new Y.Map());
  doc.getMap().set("data", new Y.Map());
  await query(
    `insert into app_private.project_document_checkpoints
       (project_id, created_at, reason, state, state_hash)
     values ($1, $2, 'load', $3, 'start')`,
    [projectId, at(-5), Buffer.from(Y.encodeStateAsUpdate(doc))],
  );
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

describe("guessing past sessions", () => {
  it("finds a service", async () => {
    await present(everyFive);
    await screenOn(-5, 70);
    await guess();
    expect(await times()).toEqual([[at(0), at(61)]]);
  });

  it("splits a project used twice", async () => {
    await present([...everyFive, ...everyFive.map((m) => m + 480)]);
    await screenOn(-5, 600);
    await guess();
    expect(await times()).toEqual([
      [at(0), at(61)],
      [at(480), at(541)],
    ]);
  });

  it("leaves out ones only seen in a preview", async () => {
    await present(everyFive);
    await screenOn(-5, 70, true);
    expect(await queued()).toEqual([]);
    await guess();
    expect(await guesses()).toEqual([]);
  });

  it("remembers what didn't look like presenting", async () => {
    await present(everyFive, { top: "data" });
    await screenOn(-5, 70);
    await guess();
    expect(await times()).toEqual([[null, null]]);
  });

  it("checks a project again only when it has something new", async () => {
    await present(everyFive);
    await screenOn(-5, 70);
    expect(await queued()).toEqual([projectId]);
    await guess();
    expect(await queued()).toEqual([]);

    const [first] = await guesses();
    await present(everyFive.map((m) => m + 480));
    await screenOn(470, 560);
    expect(await queued()).toEqual([projectId]);
    await guess();
    const after = await guesses();
    expect(after).toHaveLength(2);
    expect(after[0].id).toBe(first.id);
  });

  it("corrects a guess when a Studio sends more later", async () => {
    await present(everyFive);
    await screenOn(-5, 130);
    await guess();
    await present([65, 70, 75, 80], { origin: "synced" });
    expect(await queued()).toEqual([projectId]);
    await guess();
    expect(await times()).toEqual([[at(0), at(81)]]);
  });

  it("judges again when more arrives inside a stretch it knows", async () => {
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    await present([0, 10, 20, 40, 60], { top: "data" });
    await screenOn(-5, 70);
    await guess();
    expect(await times()).toEqual([[null, null]]);
    // From another device
    doc = other;
    await present([0, 5, 15, 25, 35, 45, 55, 60], { origin: "synced" });
    await guess();
    expect(await times()).toEqual([[at(0), at(61)]]);
  });

  it("keeps a corrected guess dismissed", async () => {
    await present(everyFive);
    await screenOn(-5, 130);
    await guess();
    await query(
      `update app_private.past_session_guesses set dismissed_at = now()
        where project_id = $1`,
      [projectId],
    );
    await present([65, 70], { origin: "synced" });
    await guess();
    const [row, ...others] = await query(
      `select ended_at, dismissed_at from app_private.past_session_guesses
        where project_id = $1`,
      [projectId],
    );
    expect(others).toEqual([]);
    expect(row.ended_at).toEqual(at(71));
    expect(row.dismissed_at).not.toBeNull();
  });

  it("checks again when the screens arrive after the changes", async () => {
    await screenOn(-500, -490);
    await present(everyFive);
    await guess();
    expect(await guesses()).toEqual([]);
    await screenOn(-5, 70);
    expect(await queued()).toEqual([projectId]);
  });

  it("waits for one still going on, then finds it", async () => {
    start = Math.floor(Date.now() / MINUTE) * MINUTE - 70 * MINUTE;
    await present(everyFive);
    await screenOn(-5, 70);
    await guess();
    expect(await guesses()).toEqual([]);
    expect(await queued()).toEqual([]);

    for (const [table, column] of [
      ["project_document_updates", "created_at"],
      ["project_document_checkpoints", "created_at"],
      ["renderer_sessions", "started_at"],
      ["renderer_sessions", "ended_at"],
    ]) {
      await query(
        `update app_private.${table} set ${column} = ${column} - interval '90 minutes'
          where project_id = $1`,
        [projectId],
      );
    }
    start -= 90 * MINUTE;
    expect(await queued()).toEqual([projectId]);
    await guess();
    expect(await times()).toEqual([[at(0), at(61)]]);
  });
});
