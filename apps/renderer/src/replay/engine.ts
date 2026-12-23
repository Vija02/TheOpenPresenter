import { outputProgramId, readOutputs, sortedOutputIds } from "@repo/layout";
import * as Y from "yjs";

export const REPLAY_ORIGIN = Symbol("replay");

export type ReplayUpdate = {
  at: number;
  author: string | null;
  update: Uint8Array;
};

export type ReplayData = {
  checkpoint: Uint8Array | null;
  /** In time order */
  updates: ReplayUpdate[];
};

const firstAfter = (updates: ReplayUpdate[], at: number) => {
  let low = 0;
  let high = updates.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (updates[mid]!.at <= at) low = mid + 1;
    else high = mid;
  }
  return low;
};

/** A fresh document as it was at `at`, and where playback continues from */
export const documentAt = (data: ReplayData, at: number) => {
  const doc = new Y.Doc();
  const cursor = firstAfter(data.updates, at);
  doc.transact(() => {
    if (data.checkpoint) Y.applyUpdate(doc, data.checkpoint);
    for (let i = 0; i < cursor; i++)
      Y.applyUpdate(doc, data.updates[i]!.update);
  }, REPLAY_ORIGIN);
  return { doc, cursor };
};

export const playUntil = (
  data: ReplayData,
  doc: Y.Doc,
  cursor: number,
  at: number,
) => {
  const end = firstAfter(data.updates, at);
  if (end <= cursor) return cursor;
  doc.transact(() => {
    for (let i = cursor; i < end; i++)
      Y.applyUpdate(doc, data.updates[i]!.update);
  }, REPLAY_ORIGIN);
  return end;
};

/** The outputs the remote offers, built-in ones included */
export const outputsOf = (doc: Y.Doc) => {
  const outputs = readOutputs(doc.getMap().toJSON() as any);
  return sortedOutputIds(outputs).map((id) => ({
    id,
    name: outputs[id]!.name || id,
    programId: outputProgramId(outputs, id),
  }));
};

export const decodeBase64 = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
