import { logger } from "@repo/observability";

import { WithPgClient } from "../../../types";
import { CLOUD_SYNC_ORIGIN_HEADER } from "../queue";
import {
  RECORDING_HEADS_PATH,
  RECORDING_HEADS_PROJECTS,
  RECORDING_MAX_ROW_BYTES,
  RECORDING_PULL_PATH,
  RECORDING_PUSH_PATH,
  type RecordingCursor,
  type RecordingHeads,
  type RecordingHeadsResponse,
  type RecordingPage,
  type RecordingPushBody,
} from "./protocol";
import { recordingsAfter, storeSyncedRecordings } from "./store";

type CloudConnection = { id: string; host: string; session_cookie: string };

export type RecordingSyncProject = { localId: string; cloudId: string };

export type RecordingSyncCounts = {
  pushed: number;
  pulled: number;
  failed: number;
  clockOffsetMs: number | null;
};

const PROJECT_CONCURRENCY = 4;
// clock_offset_ms is an integer
const MAX_OFFSET_MS = 2 ** 31 - 1;

/** A cloud from before recording sync */
class Unsupported extends Error {}

const cloudClient = (connection: CloudConnection) => {
  const headers = {
    Cookie: connection.session_cookie,
    Origin: connection.host,
    "x-top-csrf-protection": "1",
    [CLOUD_SYNC_ORIGIN_HEADER]: connection.id,
  };
  // The quickest round trip gives the best reading
  let clock: { offsetMs: number; roundTripMs: number } | null = null;

  const request = async <T>(path: string, body?: unknown): Promise<T> => {
    const sentAt = Date.now();
    const res = await fetch(new URL(path, connection.host), {
      method: body === undefined ? "GET" : "POST",
      headers:
        body === undefined
          ? headers
          : { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const receivedAt = Date.now();
    // An older cloud has no such route, so no JSON either
    const isJson = res.headers.get("content-type")?.includes("json");
    if (res.status === 404 && !isJson) throw new Unsupported(path);
    if (!res.ok) throw new Error(`${path} failed: ${res.status}`);

    const json = await res.json();
    const cloudNow = Date.parse(json.now);
    const roundTripMs = receivedAt - sentAt;
    if (
      !Number.isNaN(cloudNow) &&
      (!clock || roundTripMs < clock.roundTripMs)
    ) {
      const offsetMs = Math.round(cloudNow - (sentAt + receivedAt) / 2);
      clock = {
        offsetMs: Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, offsetMs)),
        roundTripMs,
      };
    }
    return json;
  };

  return {
    heads: async (cloudIds: string[]) => {
      const heads: RecordingHeads = {};
      for (let i = 0; i < cloudIds.length; i += RECORDING_HEADS_PROJECTS) {
        const page = await request<RecordingHeadsResponse>(
          RECORDING_HEADS_PATH,
          { projectIds: cloudIds.slice(i, i + RECORDING_HEADS_PROJECTS) },
        );
        Object.assign(heads, page.heads);
      }
      return heads;
    },
    pull: (cloudId: string, after: RecordingCursor) =>
      request<RecordingPage>(
        `${RECORDING_PULL_PATH}?${new URLSearchParams({
          projectId: cloudId,
          afterUpdate: after.update,
          afterCheckpoint: after.checkpoint,
        })}`,
      ),
    push: (body: RecordingPushBody) => request(RECORDING_PUSH_PATH, body),
    clockOffsetMs: () => clock?.offsetMs ?? null,
  };
};

type CloudClient = ReturnType<typeof cloudClient>;

type Cursors = { pushed: RecordingCursor; pulled: RecordingCursor };

// Cursors reset if the project syncs with another cloud copy
const prepareCursors = (
  withPgClient: WithPgClient,
  host: string,
  projects: RecordingSyncProject[],
) =>
  withPgClient((pgClient) =>
    pgClient.query(
      `insert into app_private.project_recording_sync
         (project_id, cloud_host, cloud_project_id)
       select p.id, $3, c.cloud_id
         from unnest($1::uuid[], $2::uuid[]) as c(local_id, cloud_id)
         join app_public.projects p on p.id = c.local_id
       on conflict (project_id) do update set
         cloud_host = excluded.cloud_host,
         cloud_project_id = excluded.cloud_project_id,
         pushed_update_id = 0, pushed_checkpoint_id = 0,
         pulled_update_id = 0, pulled_checkpoint_id = 0
       where (project_recording_sync.cloud_host,
              project_recording_sync.cloud_project_id)
         is distinct from (excluded.cloud_host, excluded.cloud_project_id)`,
      [projects.map((p) => p.localId), projects.map((p) => p.cloudId), host],
    ),
  );

const readCursors = async (
  withPgClient: WithPgClient,
  localId: string,
): Promise<Cursors | null> => {
  const {
    rows: [row],
  } = await withPgClient((pgClient) =>
    pgClient.query(
      `select pushed_update_id::text, pushed_checkpoint_id::text,
              pulled_update_id::text, pulled_checkpoint_id::text
         from app_private.project_recording_sync where project_id = $1`,
      [localId],
    ),
  );
  return row
    ? {
        pushed: {
          update: row.pushed_update_id,
          checkpoint: row.pushed_checkpoint_id,
        },
        pulled: {
          update: row.pulled_update_id,
          checkpoint: row.pulled_checkpoint_id,
        },
      }
    : null;
};

const saveCursor = (
  withPgClient: WithPgClient,
  localId: string,
  which: "pushed" | "pulled",
  cursor: RecordingCursor,
) =>
  withPgClient((pgClient) =>
    pgClient.query(
      `update app_private.project_recording_sync
          set ${which}_update_id = $2, ${which}_checkpoint_id = $3
        where project_id = $1`,
      [localId, cursor.update, cursor.checkpoint],
    ),
  );

const isNewer = (head: RecordingCursor, cursor: RecordingCursor) =>
  BigInt(head.update) > BigInt(cursor.update) ||
  BigInt(head.checkpoint) > BigInt(cursor.checkpoint);

const push = async (
  withPgClient: WithPgClient,
  cloud: CloudClient,
  project: RecordingSyncProject,
  from: RecordingCursor,
) => {
  let cursor = from;
  let pushed = 0;
  for (;;) {
    const page = await withPgClient((pgClient) =>
      recordingsAfter(pgClient, project.localId, cursor),
    );
    // Would fail on every sync
    const fits = (size: number) => size <= RECORDING_MAX_ROW_BYTES;
    const updates = page.updates.filter((u) => fits(u.update.length));
    const checkpoints = page.checkpoints.filter((c) => fits(c.state.length));
    const skipped =
      page.updates.length +
      page.checkpoints.length -
      updates.length -
      checkpoints.length;
    if (skipped > 0) {
      logger.warn(
        { projectId: project.localId, skipped },
        "Recording rows too large to sync; skipping them",
      );
    }

    if (updates.length > 0) {
      await cloud.push({
        projectId: project.cloudId,
        updates,
        checkpoints: [],
      });
    }
    if (checkpoints.length > 0) {
      await cloud.push({
        projectId: project.cloudId,
        updates: [],
        checkpoints,
      });
    }
    cursor = page.cursor;
    await saveCursor(withPgClient, project.localId, "pushed", cursor);
    pushed += updates.length;
    if (!page.more) return pushed;
  }
};

const pull = async (
  withPgClient: WithPgClient,
  cloud: CloudClient,
  project: RecordingSyncProject,
  from: RecordingCursor,
) => {
  let cursor = from;
  let pulled = 0;
  for (;;) {
    const page = await cloud.pull(project.cloudId, cursor);
    await withPgClient((pgClient) =>
      storeSyncedRecordings(
        pgClient,
        project.localId,
        page.updates,
        page.checkpoints,
        null,
      ),
    );
    cursor = page.cursor;
    await saveCursor(withPgClient, project.localId, "pulled", cursor);
    pulled += page.updates.length;
    if (!page.more) return pulled;
  }
};

/** Cursors are saved after each page, so an interrupted sync resumes */
export const syncProjectRecordings = async (
  withPgClient: WithPgClient,
  connection: CloudConnection,
  projects: RecordingSyncProject[],
): Promise<RecordingSyncCounts> => {
  const counts: RecordingSyncCounts = {
    pushed: 0,
    pulled: 0,
    failed: 0,
    clockOffsetMs: null,
  };
  if (projects.length === 0) return counts;
  const cloud = cloudClient(connection);

  let heads: RecordingHeads;
  try {
    heads = await cloud.heads(projects.map((p) => p.cloudId));
  } catch (err) {
    // Rows wait here until the cloud is updated
    if (err instanceof Unsupported) return counts;
    throw err;
  }
  await prepareCursors(withPgClient, connection.host, projects);

  const syncOne = async (project: RecordingSyncProject) => {
    const cursors = await readCursors(withPgClient, project.localId);
    if (!cursors) return;
    counts.pushed += await push(withPgClient, cloud, project, cursors.pushed);
    const head = heads[project.cloudId];
    if (head && isNewer(head, cursors.pulled)) {
      counts.pulled += await pull(withPgClient, cloud, project, cursors.pulled);
    }
  };

  let supported = true;
  const pending = [...projects];
  const worker = async () => {
    let project: RecordingSyncProject | undefined;
    while (supported && (project = pending.shift())) {
      try {
        await syncOne(project);
      } catch (err) {
        if (err instanceof Unsupported) {
          supported = false;
        } else {
          counts.failed += 1;
          logger.warn(
            { err, projectId: project.localId },
            "Failed to sync project recordings",
          );
        }
      }
    }
  };
  await Promise.all(Array.from({ length: PROJECT_CONCURRENCY }, worker));

  counts.clockOffsetMs = cloud.clockOffsetMs();
  return counts;
};
