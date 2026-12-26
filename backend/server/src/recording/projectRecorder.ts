import { isTransactionOrigin } from "@hocuspocus/server";
import { recording as recordingLog } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import * as Y from "yjs";

import { isEcho } from "../middleware/cloudDocumentBridge/protocol";
import { AuthorResolver, type ResolvedAuthor } from "./authors";
import { recordedProjects } from "./enabled";

export { isRecordingEnabled } from "./enabled";

const FLUSH_DELAY_MS = 500;
const FLUSH_MAX_BYTES = 1024 * 1024;
// A checkpoint copies the whole document, which can be megabytes
const CHECKPOINT_SHARE_OF_STATE = 0.5;
const CHECKPOINT_MIN_BYTES = 64 * 1024;
const CHECKPOINT_EVERY_UPDATES = 5_000;

type CheckpointReason = "load" | "interval" | "unload";

export type AuthorKey = {
  source: "connection" | "server";
  sessionId: string | null;
  screenId: string | null;
};

type Pending = { update: Uint8Array; createdAt: Date; author: AuthorKey };

/** Null for changes recorded on the other side of the cloud bridge */
export const authorFromOrigin = (origin: unknown): AuthorKey | null => {
  if (isEcho(origin)) return null;
  if (isTransactionOrigin(origin)) {
    if (origin.source === "redis") return null;
    if (origin.source === "connection") {
      const ctx = (origin.connection.context ?? {}) as Record<string, unknown>;
      if (ctx.is_cloud_bridge) return null;
      return {
        source: "connection",
        sessionId: (ctx.session_id as string | null) ?? null,
        screenId: (ctx.screen_id as string | null) ?? null,
      };
    }
  }
  return { source: "server", sessionId: null, screenId: null };
};

const sameAuthor = (a: AuthorKey, b: AuthorKey) =>
  a.source === b.source &&
  a.sessionId === b.sessionId &&
  a.screenId === b.screenId;

/** Typing sends a change per keystroke; one row per author per flush is enough */
export const groupByAuthor = (pending: Pending[]): Pending[] => {
  const groups: Pending[][] = [];
  for (const item of pending) {
    const last = groups[groups.length - 1];
    if (last && sameAuthor(last[0]!.author, item.author)) last.push(item);
    else groups.push([item]);
  }
  return groups.map((group) => ({
    update:
      group.length === 1
        ? group[0]!.update
        : Y.mergeUpdates(group.map((x) => x.update)),
    createdAt: group[group.length - 1]!.createdAt,
    author: group[0]!.author,
  }));
};

const hashState = (state: Uint8Array) =>
  createHash("sha256").update(state).digest("hex");

class ProjectRecording {
  private pending: Pending[] = [];
  private pendingBytes = 0;
  private timer: NodeJS.Timeout | null = null;
  /** Keeps ids and checkpoints in order */
  private chain: Promise<void> = Promise.resolve();
  private lastCheckpointHash: string | null = null;
  private lastCheckpointSize: number | null = null;
  private updatesSinceCheckpoint = 0;
  private bytesSinceCheckpoint = 0;
  private checkpointInFlight = false;
  private lastUpdateId: string | null = null;
  /** Only a checkpoint can hold these */
  private hasUnloggedChanges = false;

  constructor(
    private readonly pool: Pool,
    private readonly authors: AuthorResolver,
    readonly projectId: string,
    readonly doc: Y.Doc,
  ) {}

  listen() {
    this.doc.on("update", this.onUpdate);
  }

  stop() {
    this.doc.off("update", this.onUpdate);
  }

  discard() {
    this.stop();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = [];
  }

  enqueue(task: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(task).catch((err) => {
      this.hasUnloggedChanges = true;
      // Recording must never break editing
      logger.error(
        { err, projectId: this.projectId },
        "Failed to write project recording",
      );
    });
    return this.chain;
  }

  /** Runs first in the queue, so no row is written before we know the last stored id */
  start(
    loadedState: Uint8Array,
    loaded: Y.Snapshot,
    loadedAt: Date,
  ): Promise<void> {
    this.lastCheckpointSize = loadedState.byteLength;
    return this.enqueue(async () => {
      const {
        rows: [last],
      } = await this.pool.query<{ last_id: string | null }>(
        `select max(id)::text as last_id
           from app_private.project_document_updates
          where project_id = $1 and origin = 'local'`,
        [this.projectId],
      );
      this.lastUpdateId = last?.last_id ?? null;
      if (await this.isInLog(loaded, loadedAt)) return;
      // Catches changes made while closed: upgrades, imports, cloud merges
      await this.writeCheckpoint("load", loadedState, loadedAt);
    });
  }

  /** Whether a replay would already give the loaded document */
  private async isInLog(loaded: Y.Snapshot, loadedAt: Date) {
    const checkpoint = await recordingLog.checkpointAtOrBefore(
      this.pool,
      this.projectId,
      loadedAt,
    );
    if (!checkpoint) return false;
    this.lastCheckpointHash = checkpoint.state_hash;

    const rows = await recordingLog.updatesBetween(
      this.pool,
      this.projectId,
      checkpoint.upto_update_id,
      null,
      loadedAt,
      CHECKPOINT_EVERY_UPDATES + 1,
    );
    if (rows.length > CHECKPOINT_EVERY_UPDATES) return false;

    const rebuilt = new Y.Doc();
    Y.applyUpdate(rebuilt, checkpoint.state);
    for (const row of rows) Y.applyUpdate(rebuilt, row.update);
    // Not by hash: the same document can encode to different bytes
    const same = Y.equalSnapshots(Y.snapshot(rebuilt), loaded);
    rebuilt.destroy();
    if (!same) return false;

    // Carried over, so many short sessions still add up to a checkpoint
    for (const row of rows) {
      if (row.origin !== "local") continue;
      this.updatesSinceCheckpoint += 1;
      this.bytesSinceCheckpoint += row.update.byteLength;
    }
    return true;
  }

  private onUpdate = (update: Uint8Array, origin: unknown) => {
    const author = authorFromOrigin(origin);
    if (!author) {
      this.hasUnloggedChanges = true;
      return;
    }
    this.pending.push({ update, createdAt: new Date(), author });
    this.pendingBytes += update.byteLength;
    if (this.pendingBytes >= FLUSH_MAX_BYTES) {
      this.flush();
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), FLUSH_DELAY_MS);
      this.timer.unref?.();
    }
  };

  flush({ unloading = false } = {}): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const batch = this.pending;
    this.pending = [];
    this.pendingBytes = 0;
    this.updatesSinceCheckpoint += batch.length;
    for (const item of batch)
      this.bytesSinceCheckpoint += item.update.byteLength;

    const due =
      !this.checkpointInFlight &&
      (this.updatesSinceCheckpoint >= CHECKPOINT_EVERY_UPDATES ||
        (this.lastCheckpointSize !== null &&
          this.bytesSinceCheckpoint >=
            Math.max(
              CHECKPOINT_MIN_BYTES,
              this.lastCheckpointSize * CHECKPOINT_SHARE_OF_STATE,
            )));
    const reason: CheckpointReason | null =
      due || (unloading && this.hasUnloggedChanges)
        ? unloading
          ? "unload"
          : "interval"
        : null;

    // Taken with the batch, so it matches the rows written up to it
    const state =
      reason && !this.doc.isDestroyed ? Y.encodeStateAsUpdate(this.doc) : null;
    const createdAt = new Date();
    const counted = {
      updates: this.updatesSinceCheckpoint,
      bytes: this.bytesSinceCheckpoint,
    };
    if (state) {
      this.checkpointInFlight = true;
      this.hasUnloggedChanges = false;
    }

    return this.enqueue(async () => {
      try {
        if (batch.length > 0) await this.writeUpdates(batch);
        if (reason && state) {
          await this.writeCheckpoint(reason, state, createdAt);
          // Only once written, so a failed one is retried soon
          this.updatesSinceCheckpoint -= counted.updates;
          this.bytesSinceCheckpoint -= counted.bytes;
        }
      } finally {
        if (state) this.checkpointInFlight = false;
      }
    });
  }

  private async writeUpdates(batch: Pending[]) {
    const rows = groupByAuthor(batch);
    const authors: ResolvedAuthor[] = [];
    for (const row of rows) {
      authors.push(await this.authors.resolve(this.projectId, row.author));
    }

    const {
      rows: [result],
    } = await this.pool.query<{ last_id: string | null }>(
      `with inserted as (
         insert into app_private.project_document_updates
           (project_id, created_at, source, author_user_id, author_screen_id,
            author_cloud_user_id, author_name, author_kind, update)
         select $1, u.created_at, u.source, usr.id, scr.id,
                u.cloud_user_id, u.author_name,
                case when u.user_id is not null then 'user'
                     when u.screen_id is not null then 'screen' end,
                u.update
         from unnest($2::timestamptz[], $3::text[], $4::uuid[], $5::uuid[],
                     $6::uuid[], $7::text[], $8::bytea[])
           with ordinality as u(created_at, source, user_id, screen_id,
                                cloud_user_id, author_name, update, ord)
         -- Deleted meanwhile: keep the change, without the author
         left join app_public.users usr on usr.id = u.user_id
         left join app_public.screens scr on scr.id = u.screen_id
         order by u.ord
         returning id
       )
       select max(id)::text as last_id from inserted`,
      [
        this.projectId,
        rows.map((r) => r.createdAt),
        rows.map((r) => r.author.source),
        authors.map((a) => a.userId),
        authors.map((a) => a.screenId),
        authors.map((a) => a.cloudUserId),
        authors.map((a) => a.name),
        rows.map((r) => Buffer.from(r.update)),
      ],
    );
    if (result?.last_id) this.lastUpdateId = result.last_id;
  }

  private async writeCheckpoint(
    reason: CheckpointReason,
    state: Uint8Array,
    createdAt: Date,
  ) {
    const hash = hashState(state);
    this.lastCheckpointSize = state.byteLength;
    if (hash === this.lastCheckpointHash) return;

    await this.pool.query(
      `insert into app_private.project_document_checkpoints
         (project_id, created_at, upto_update_id, reason, state, state_hash)
       values ($1, $2, $3, $4, $5, $6)`,
      [
        this.projectId,
        createdAt,
        this.lastUpdateId,
        reason,
        Buffer.from(state),
        hash,
      ],
    );
    this.lastCheckpointHash = hash;
  }
}

/** See docs/proposals/PROJECT-RECORDING.md */
export class ProjectRecorder {
  private readonly recordings = new Map<string, ProjectRecording>();
  private readonly authors: AuthorResolver;

  constructor(private readonly pool: Pool) {
    this.authors = new AuthorResolver(pool);
  }

  /** Call before anything else changes the loaded document. Never rejects */
  startRecording(projectId: string, doc: Y.Doc): Promise<void> {
    this.recordings.get(projectId)?.stop();

    const recording = new ProjectRecording(
      this.pool,
      this.authors,
      projectId,
      doc,
    );
    this.recordings.set(projectId, recording);
    recordedProjects.add(projectId);
    doc.once("destroy", () => {
      recording.stop();
      this.forget(projectId, recording);
      recording.flush();
    });
    recording.listen();
    return recording.start(
      Y.encodeStateAsUpdate(doc),
      Y.snapshot(doc),
      new Date(),
    );
  }

  /** The load failed: nothing of it should be kept */
  discard(projectId: string) {
    const recording = this.recordings.get(projectId);
    if (!recording) return;
    recording.discard();
    this.forget(projectId, recording);
  }

  private forget(projectId: string, recording: ProjectRecording) {
    if (this.recordings.get(projectId) !== recording) return;
    this.recordings.delete(projectId);
    recordedProjects.delete(projectId);
  }

  async flushForUnload(projectId: string) {
    await this.recordings.get(projectId)?.flush({ unloading: true });
  }

  async flushAll() {
    await Promise.all([...this.recordings.values()].map((r) => r.flush()));
  }
}
