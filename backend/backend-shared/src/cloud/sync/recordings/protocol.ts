export const RECORDING_HEADS_PATH = "/projectRecording/sync/heads";
export const RECORDING_PULL_PATH = "/projectRecording/sync/pull";
export const RECORDING_PUSH_PATH = "/projectRecording/sync/push";

export const RECORDING_HEADS_PROJECTS = 500;
export const RECORDING_PAGE_UPDATES = 1000;
export const RECORDING_PAGE_CHECKPOINTS = 2;
export const RECORDING_PAGE_BYTES = 12 * 1024 * 1024;
// Base64, under the cloud's 64 MB request limit
export const RECORDING_MAX_ROW_BYTES = 60 * 1024 * 1024;

export type RecordingCursor = { update: string; checkpoint: string };

export type SyncedUpdate = {
  uid: string;
  at: string;
  source: "connection" | "server";
  /** Users don't sync, so names travel as text */
  authorName: string | null;
  authorKind: "user" | "screen" | null;
  /** For changes made as the studio's auto-login user */
  authorCloudUserId: string | null;
  /** base64 */
  update: string;
};

export type SyncedCheckpoint = {
  uid: string;
  at: string;
  reason: "load" | "interval" | "unload";
  stateHash: string;
  /** base64 */
  state: string;
};

export type RecordingPage = {
  /** For the studio's clock check */
  now: string;
  /** Past every row looked at, served or not */
  cursor: RecordingCursor;
  updates: SyncedUpdate[];
  checkpoints: SyncedCheckpoint[];
  more: boolean;
};

export type RecordingHeads = Record<string, RecordingCursor>;

export type RecordingHeadsResponse = { now: string; heads: RecordingHeads };

export type RecordingPushBody = {
  projectId: string;
  updates: SyncedUpdate[];
  checkpoints: SyncedCheckpoint[];
};

/** Null shows as automatic. Needs `d`, `u` and `s` */
export const RECORDING_AUTHOR_SQL = `case
  when d.author_name is not null then d.author_name
  when u.id is not null then coalesce(nullif(u.name, ''), u.username)
  when s.id is not null then s.name
  when d.author_kind = 'user' then '(Deleted user)'
  when d.author_kind = 'screen' then '(Deleted screen)'
end`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

const isUuid = (v: unknown) => typeof v === "string" && UUID.test(v);
const isTime = (v: unknown) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v));
const isBase64 = (v: unknown) => typeof v === "string" && BASE64.test(v);
const oneOf = (v: unknown, values: unknown[]) => values.includes(v);

const isSyncedUpdate = (u: any): u is SyncedUpdate =>
  !!u &&
  isUuid(u.uid) &&
  isTime(u.at) &&
  oneOf(u.source, ["connection", "server"]) &&
  (u.authorName === null ||
    (typeof u.authorName === "string" && u.authorName.length <= 200)) &&
  oneOf(u.authorKind, ["user", "screen", null]) &&
  (u.authorCloudUserId === null || isUuid(u.authorCloudUserId)) &&
  isBase64(u.update);

const isSyncedCheckpoint = (c: any): c is SyncedCheckpoint =>
  !!c &&
  isUuid(c.uid) &&
  isTime(c.at) &&
  oneOf(c.reason, ["load", "interval", "unload"]) &&
  typeof c.stateHash === "string" &&
  c.stateHash.length <= 128 &&
  isBase64(c.state);

export const parseRecordingPush = (body: any): RecordingPushBody | null => {
  if (!body || !isUuid(body.projectId)) return null;
  const { updates, checkpoints } = body;
  if (
    !Array.isArray(updates) ||
    !Array.isArray(checkpoints) ||
    updates.length > RECORDING_PAGE_UPDATES ||
    checkpoints.length > RECORDING_PAGE_CHECKPOINTS ||
    !updates.every(isSyncedUpdate) ||
    !checkpoints.every(isSyncedCheckpoint)
  ) {
    return null;
  }
  return { projectId: body.projectId, updates, checkpoints };
};
