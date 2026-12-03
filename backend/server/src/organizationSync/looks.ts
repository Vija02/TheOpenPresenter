import { toYjs } from "@repo/base-plugin/server";
import { Pool } from "pg";
import * as Y from "yjs";

import { LookOutputs, planFirstSync, stableStringify } from "./plan";
import { FirstSyncContext, createOrganizationStore } from "./store";

const store = createOrganizationStore({
  table: "organization_looks",
  column: "look",
  docKey: "looks",
  syncedKey: "looksOrganizationId",
  channel: "organization_looks",
  label: "looks",
});

const readOutputs = (document: Y.Doc): LookOutputs | null => {
  const outputs = document.getMap().get("outputs");
  return outputs instanceof Y.Map ? outputs.toJSON() : null;
};

const writeOutputs = (document: Y.Doc, changed: LookOutputs) => {
  const outputs = document.getMap().get("outputs");
  if (!(outputs instanceof Y.Map)) return;
  for (const [id, output] of Object.entries(changed)) {
    outputs.set(id, toYjs(output));
  }
};

const newKeyFor = (taken: Set<string>) => (prefix: string) => {
  let key: string;
  do {
    key = `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
  } while (taken.has(key));
  taken.add(key);
  return key;
};

const firstSync = ({
  document,
  projectName,
  rows,
  entries: looks,
}: FirstSyncContext) => {
  const taken = new Set([...Object.keys(looks), ...rows.map((r) => r.key)]);
  const moved = planFirstSync(
    looks,
    readOutputs(document),
    rows,
    projectName,
    newKeyFor(taken),
  );
  if (!moved.renamed) return looks;
  document.transact(() => {
    store.write(
      document,
      Object.fromEntries(
        Object.entries(moved.looks).filter(
          ([key, look]) =>
            stableStringify(looks[key]) !== stableStringify(look),
        ),
      ),
      Object.keys(looks).filter((key) => !(key in moved.looks)),
    );
    writeOutputs(document, moved.outputs);
  });
  return moved.looks;
};

export const loadOrganizationLooks = (
  rootPool: Pool,
  documentName: string,
  document: Y.Doc,
  organizationId: string,
  /** Names the copies of looks that clash on a first sync */
  projectName: string,
) =>
  store.load(
    rootPool,
    documentName,
    document,
    organizationId,
    projectName,
    firstSync,
  );

export const forgetOrganizationLooks = store.forget;
