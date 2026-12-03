import {
  MAIN_OUTPUT_ID,
  createSimpleOutputLayout,
  newOutputId,
  readOutputs,
} from "@repo/layout";
import { Pool } from "pg";
import * as Y from "yjs";

import { planOutputsFirstSync } from "./outputsPlan";
import { stableStringify } from "./plan";
import { Entries, FirstSyncContext, createOrganizationStore } from "./store";

const store = createOrganizationStore({
  table: "organization_outputs",
  column: "output",
  docKey: "outputs",
  syncedKey: "outputsOrganizationId",
  channel: "organization_outputs",
  label: "outputs",
});

const firstSync = async ({
  pool,
  document,
  documentName,
  projectName,
  rows,
  entries: stored,
}: FirstSyncContext): Promise<Entries> => {
  const hasStored = Object.keys(stored).length > 0;
  // A new project's defaults would bring back outputs the organization deleted
  let doc: Entries =
    hasStored || rows.length === 0
      ? readOutputs({
          renderer:
            (document.getMap().get("renderer") as Y.Map<any>)?.toJSON() ?? {},
          outputs: hasStored ? (stored as any) : null,
        })
      : {};
  if (!doc[MAIN_OUTPUT_ID] && !rows.some((row) => row.key === MAIN_OUTPUT_ID)) {
    doc = {
      ...doc,
      [MAIN_OUTPUT_ID]: { name: "Main", layout: createSimpleOutputLayout() },
    };
  }

  const { outputs, renames } = planOutputsFirstSync(
    doc as any,
    rows,
    projectName,
    newOutputId,
    Date.now(),
  );
  store.write(
    document,
    Object.fromEntries(
      Object.entries(outputs).filter(
        ([id, output]) =>
          stableStringify(stored[id]) !== stableStringify(output),
      ),
    ),
    Object.keys(stored).filter((id) => !(id in outputs)),
  );
  for (const [from, to] of renames) {
    await pool.query(
      `update app_public.screens set current_renderer_id = $3
        where current_project_id = $1 and current_renderer_id = $2`,
      [documentName, from, to],
    );
  }
  return outputs;
};

export const loadOrganizationOutputs = (
  rootPool: Pool,
  documentName: string,
  document: Y.Doc,
  organizationId: string,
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

export const forgetOrganizationOutputs = store.forget;
