/// <reference lib="webworker" />
// Only types come from @repo/lib: it pulls in React and storage code that
// doesn't belong in a worker. Constants and paths arrive in the config message.
import type {
  CaptureEndRequest,
  CapturePiecesResponse,
  CaptureRegisterTrackRequest,
} from "@repo/lib";

import { JournalTrack, journal } from "./journal";
import { CAPTURE_STATUS_CHANNEL } from "./workerProtocol";
import type {
  WorkerConfig,
  WorkerInMessage,
  WorkerOutMessage,
  WorkerTrackStatus,
} from "./workerProtocol";

declare const self: DedicatedWorkerGlobalScope;

let config: WorkerConfig | null = null;
const post = (message: WorkerOutMessage) => self.postMessage(message);

const pieceName = (seq: number) => `${seq}.part`;

const captureDir = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle("capture", {
    create: true,
  });

const trackDir = async (trackId: string, create = true) =>
  (await captureDir()).getDirectoryHandle(trackId, { create });

const removeTrackDir = async (trackId: string) => {
  try {
    await (await captureDir()).removeEntry(trackId, { recursive: true });
  } catch {
    // Already gone
  }
};

type Writer = {
  seq: number;
  handle: any | null;
  size: number;
  bytes: number;
  failed: boolean;
};
const writers = new Map<string, Writer>();

// Chunks must land in order, and some browsers make handle calls async
let writeQueue: Promise<unknown> = Promise.resolve();
const enqueue = (fn: () => Promise<void>) => {
  writeQueue = writeQueue.then(fn, fn);
  return writeQueue;
};

const openPiece = async (trackId: string, writer: Writer) => {
  const dir = await trackDir(trackId);
  const file = await dir.getFileHandle(pieceName(writer.seq), { create: true });
  writer.handle = await (file as any).createSyncAccessHandle();
  writer.size = await writer.handle.getSize();
};

const sealPiece = async (writer: Writer) => {
  if (!writer.handle) return;
  await writer.handle.flush();
  await writer.handle.close();
  writer.handle = null;
  if (writer.size > 0) writer.seq++;
  writer.size = 0;
};

const startWriter = async (trackId: string) => {
  const track = await journal.get(trackId);
  writers.set(trackId, {
    seq: track?.sealedPieces ?? 0,
    handle: null,
    size: 0,
    bytes: track?.bytesRecorded ?? 0,
    failed: false,
  });
};

const writeChunk = async (
  trackId: string,
  data: ArrayBuffer,
  durationMs: number,
) => {
  const writer = writers.get(trackId);
  if (!writer || writer.failed || !config) return;
  try {
    if (!writer.handle) await openPiece(trackId, writer);
    const written = await writer.handle.write(new Uint8Array(data), {
      at: writer.size,
    });
    // Flushed per chunk, so a crash loses at most the chunk being written
    await writer.handle.flush();
    writer.size += written;
    writer.bytes += written;

    let sealed: number | null = null;
    if (writer.size >= config.pieceTargetBytes) {
      await sealPiece(writer);
      sealed = writer.seq;
    }
    await journal.update(trackId, (t) => ({
      bytesRecorded: writer.bytes,
      durationMs,
      ...(sealed !== null
        ? { sealedPieces: Math.max(t.sealedPieces, sealed) }
        : {}),
    }));
    if (sealed !== null) kick();
  } catch (err: any) {
    writer.failed = true;
    post({
      type: "writeError",
      trackId,
      quota: err?.name === "QuotaExceededError",
      message: String(err?.message ?? err),
    });
  }
};

const stopWriter = async (
  trackId: string,
  end: {
    reason: JournalTrack["endReason"];
    endedAt: number;
    durationMs: number;
  },
) => {
  const writer = writers.get(trackId);
  try {
    if (writer) await sealPiece(writer);
  } catch {
    // The piece keeps what was flushed
  }
  writers.delete(trackId);
  try {
    await journal.update(trackId, (t) => ({
      state: "ended",
      endReason: end.reason,
      endedAt: end.endedAt,
      durationMs: Math.max(t.durationMs, end.durationMs),
      sealedPieces: Math.max(t.sealedPieces, writer?.seq ?? 0),
    }));
  } finally {
    // The page waits for this; it must arrive even if the journal write fails
    post({ type: "stopped", trackId });
    kick();
  }
};

/**
 * Closes a track whose recorder died (crash, closed tab). The piece it was
 * writing keeps everything flushed, so it becomes the last piece.
 */
const recoverTrack = async (trackId: string) => {
  // Every open window looks for these: one at a time, so it's sealed once
  await navigator.locks.request(`top-capture-recover:${trackId}`, () =>
    recoverTrackNow(trackId),
  );
};

const recoverTrackNow = async (trackId: string) => {
  const track = await journal.get(trackId);
  if (!track || track.state !== "recording") return;
  let sealed = track.sealedPieces;
  try {
    const dir = await trackDir(trackId);
    const file = await dir.getFileHandle(pieceName(sealed));
    const size = (await file.getFile()).size;
    if (size > 0) sealed++;
    else await dir.removeEntry(pieceName(sealed));
  } catch {
    // No open piece
  }
  await journal.update(trackId, () => ({
    state: "ended",
    endReason: "interrupted",
    endedAt: track.startedAt + track.durationMs,
    sealedPieces: sealed,
  }));
  post({ type: "recovered", trackId });
  kick();
};

let wake: (() => void) | null = null;
const kick = () => wake?.();

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      wake = null;
      resolve();
    }
    wake = done;
  });

const url = (template: string, trackId?: string, seq?: number) =>
  config!.origin +
  template
    .replace(":trackId", trackId ?? "")
    .replace(":seq", String(seq ?? ""));

const request = (
  template: string,
  track: JournalTrack,
  init: RequestInit & { seq?: number } = {},
) => {
  const { seq, headers, ...rest } = init;
  return fetch(url(template, track.id, seq), {
    ...rest,
    headers: {
      ...config!.headers,
      [config!.deviceHeader]: track.credential,
      ...(headers as Record<string, string>),
    },
  });
};

class Retry extends Error {}

const REFUSED_GIVE_UP_MS = 7 * 24 * 60 * 60 * 1000;

/** How long a recording the server refused stays on the device */
const FAILED_KEEP_MS = 24 * 60 * 60 * 1000;

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

const fail = async (trackId: string, error: string) => {
  await journal.update(trackId, () => ({ error, failedAt: Date.now() }));
};

const register = async (track: JournalTrack) => {
  const body: CaptureRegisterTrackRequest = {
    id: track.id,
    takeId: track.takeId,
    mimeType: track.mimeType,
    startedAt: track.startedAt,
    clockOffsetMs: track.clockOffsetMs,
  };
  const res = await request(config!.paths.tracks, track, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    await journal.update(track.id, () => ({
      registered: true,
      refusedSince: undefined,
    }));
    return;
  }
  if (res.status === 401) {
    // Removed from the project. Set up again, the page passes on a new secret;
    // after a week nobody will, so stop trying and free the space
    const since = track.refusedSince ?? Date.now();
    if (Date.now() - since > REFUSED_GIVE_UP_MS) {
      await fail(track.id, "This camera was removed from the project");
      return;
    }
    if (!track.refusedSince) {
      await journal.update(track.id, () => ({ refusedSince: since }));
    }
    throw new Retry();
  }
  if (res.status === 400) {
    await fail(track.id, "The recording it belongs to was removed");
    return;
  }
  if (res.status === 409) {
    await fail(track.id, "The server already has a different recording here");
    return;
  }
  throw new Retry();
};

const reconciled = new Set<string>();

/** Asks what the server already has, in case an answer got lost on the way */
const reconcile = async (track: JournalTrack) => {
  const res = await request(config!.paths.pieces, track);
  if (res.status === 401 || res.status === 404) {
    await journal.update(track.id, () => ({ registered: false }));
    throw new Retry();
  }
  if (!res.ok) throw new Retry();
  const body = (await res.json()) as CapturePiecesResponse;
  const server = new Set(body.seqs);
  await journal.update(track.id, (t) => ({
    confirmed: Array.from(new Set([...t.confirmed, ...server])).sort(
      (a, b) => a - b,
    ),
  }));
  const dir = await trackDir(track.id);
  for (const seq of server) {
    if (seq < track.sealedPieces) {
      await dir.removeEntry(pieceName(seq)).catch(() => {});
    }
  }
  reconciled.add(track.id);
};

const uploading = new Set<string>();
const checksumFailures = new Map<string, number>();

const uploadPiece = async (track: JournalTrack, seq: number) => {
  const key = `${track.id}:${seq}`;
  uploading.add(key);
  try {
    const dir = await trackDir(track.id);
    let data: ArrayBuffer;
    try {
      data = await (
        await (await dir.getFileHandle(pieceName(seq))).getFile()
      ).arrayBuffer();
    } catch {
      await fail(track.id, `Piece ${seq} is missing from this device`);
      return;
    }
    const res = await request(config!.paths.piece, track, {
      method: "PUT",
      seq,
      headers: {
        "content-type": "application/octet-stream",
        [config!.sha256Header]: toHex(
          await crypto.subtle.digest("SHA-256", data),
        ),
      },
      body: data,
    });
    if (res.ok) {
      await journal.update(track.id, (t) => ({
        confirmed: t.confirmed.includes(seq)
          ? t.confirmed
          : [...t.confirmed, seq].sort((a, b) => a - b),
      }));
      // Only deleted once the server has confirmed the checksum
      await dir.removeEntry(pieceName(seq)).catch(() => {});
      return;
    }
    if (res.status === 401 || res.status === 404) {
      await journal.update(track.id, () => ({ registered: false }));
      reconciled.delete(track.id);
      throw new Retry();
    }
    if (res.status === 400) {
      const count = (checksumFailures.get(key) ?? 0) + 1;
      checksumFailures.set(key, count);
      if (count >= 5)
        await fail(track.id, `Piece ${seq} keeps arriving damaged`);
      throw new Retry();
    }
    if (res.status === 409) {
      await fail(track.id, `The server refused piece ${seq}`);
      return;
    }
    throw new Retry();
  } finally {
    uploading.delete(key);
  }
};

const sendEnd = async (track: JournalTrack) => {
  const body: CaptureEndRequest = {
    pieceCount: track.sealedPieces,
    reason: track.endReason ?? "interrupted",
    durationMs: track.durationMs,
    endedAt: track.endedAt ?? track.startedAt + track.durationMs,
  };
  const res = await request(config!.paths.end, track, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    await journal.update(track.id, () => ({ endAcked: true }));
    return;
  }
  if (res.status === 401 || res.status === 404) {
    await journal.update(track.id, () => ({ registered: false }));
    reconciled.delete(track.id);
    throw new Retry();
  }
  if (res.status === 409) {
    await fail(track.id, "The server disagrees about how long this is");
    return;
  }
  throw new Retry();
};

const isDone = (t: JournalTrack) =>
  t.state === "ended" &&
  t.endAcked &&
  t.confirmed.filter((seq) => seq < t.sealedPieces).length >= t.sealedPieces;

let lastOk = true;

const statusChannel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel(CAPTURE_STATUS_CHANNEL);

const report = (tracks: JournalTrack[]) => {
  const status: WorkerTrackStatus[] = tracks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    takeId: t.takeId,
    sourceId: t.sourceId,
    state: t.state,
    sealedPieces: t.sealedPieces,
    confirmedPieces: t.confirmed.length,
    bytesRecorded: t.bytesRecorded,
    durationMs: t.durationMs,
    error: t.error,
  }));
  const message: WorkerOutMessage = {
    type: "status",
    tracks: status,
    online: lastOk,
  };
  // Only one tab runs the uploader, but every tab shows its progress
  if (statusChannel) statusChannel.postMessage(message);
  else post(message);
};

const MAX_PARALLEL = 2;

/** One round of work. Throws Retry when the server can't be reached */
const pass = async () => {
  // One track the server won't take yet mustn't hold up the others
  let retry = false;
  const attempt = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      if (!(err instanceof Retry) && !(err instanceof TypeError)) {
        post({ type: "log", message: String((err as Error)?.message ?? err) });
      }
      retry = true;
    }
  };

  let tracks = await journal.all();
  report(tracks);

  for (const track of tracks) {
    if (track.error) continue;
    if (!track.registered) await attempt(() => register(track));
  }
  tracks = await journal.all();
  for (const track of tracks) {
    if (track.error || !track.registered || reconciled.has(track.id)) continue;
    await attempt(() => reconcile(track));
  }

  // Oldest track and oldest piece first, so the playable part keeps growing
  tracks = await journal.all();
  const queue: [JournalTrack, number][] = [];
  for (const track of tracks) {
    if (track.error || !track.registered) continue;
    for (let seq = 0; seq < track.sealedPieces; seq++) {
      if (
        !track.confirmed.includes(seq) &&
        !uploading.has(`${track.id}:${seq}`)
      ) {
        queue.push([track, seq]);
      }
    }
  }
  const workers = Array.from(
    { length: Math.min(MAX_PARALLEL, queue.length) },
    async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [track, seq] = next;
        await attempt(() => uploadPiece(track, seq));
        report(await journal.all());
      }
    },
  );
  await Promise.all(workers);

  tracks = await journal.all();
  for (const track of tracks) {
    if (track.error || !track.registered) continue;
    if (track.state === "ended" && !track.endAcked) {
      await attempt(() => sendEnd(track));
    }
  }

  for (const track of await journal.all()) {
    // The server won't take it, and nothing here can fix that: free the space
    // once the page has shown why for a while
    const failedLongAgo =
      !!track.error &&
      Date.now() - (track.failedAt ?? track.createdAt) > FAILED_KEEP_MS;
    if (isDone(track) || failedLongAgo) {
      await removeTrackDir(track.id);
      await journal.remove(track.id);
      reconciled.delete(track.id);
    }
  }
  report(await journal.all());
  if (retry) throw new Retry();
};

const runUploader = async () => {
  let backoff = 1000;
  for (;;) {
    if (!config) {
      await sleep(500);
      continue;
    }
    try {
      await pass();
      lastOk = true;
      backoff = 1000;
      await sleep(1000);
    } catch (err) {
      lastOk = false;
      if (!(err instanceof Retry) && !(err instanceof TypeError)) {
        post({ type: "log", message: String((err as Error)?.message ?? err) });
      }
      report(await journal.all().catch(() => []));
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 30_000);
    }
  }
};

// One uploader per browser: other tabs wait here and take over if it closes
navigator.locks.request("top-capture-uploader", () => runUploader());

self.onmessage = (event: MessageEvent<WorkerInMessage>) => {
  const message = event.data;
  switch (message.type) {
    case "config":
      config = message.config;
      kick();
      break;
    case "start":
      enqueue(() => startWriter(message.trackId));
      break;
    case "chunk":
      enqueue(() =>
        writeChunk(message.trackId, message.data, message.durationMs),
      );
      break;
    case "stop":
      enqueue(() => stopWriter(message.trackId, message));
      break;
    case "recover":
      enqueue(() => recoverTrack(message.trackId));
      break;
    case "kick":
      kick();
      break;
  }
};
