import { listenToChannel, toYjs } from "@repo/base-plugin/server";
import { logger } from "@repo/observability";
import { Pool } from "pg";
import * as Y from "yjs";

import {
  LookOutputs,
  LookRow,
  planFirstSync,
  planLoad,
  stableStringify,
} from "./plan";

const LOOKS_KEY = "looks";
const OUTPUTS_KEY = "outputs";
/** The organization the doc's looks last synced with */
const SYNCED_KEY = "looksOrganizationId";

type Looks = Record<string, unknown>;

let pool: Pool | null = null;
/** Open projects, by document name (the project id) */
const organizationByDocument = new Map<string, string>();
const documents = new Map<string, Y.Doc>();

const fetchRows = async (
  organizationId: string,
  key: string | null = null,
): Promise<LookRow[]> => {
  const { rows } = await pool!.query<LookRow>(
    `select key, look, deleted_at is not null as deleted
       from app_public.organization_looks
      where organization_id = $1 and ($2::text is null or key = $2)
      order by created_at, key`,
    [organizationId, key],
  );
  return rows;
};

const readLooks = (document: Y.Doc): Looks => {
  const looks = document.getMap().get(LOOKS_KEY);
  return looks instanceof Y.Map ? looks.toJSON() : {};
};

const writeLooks = (document: Y.Doc, set: Looks, remove: string[]) => {
  if (Object.keys(set).length === 0 && remove.length === 0) return;
  const state = document.getMap();
  document.transact(() => {
    let looks = state.get(LOOKS_KEY);
    if (!(looks instanceof Y.Map)) {
      looks = new Y.Map();
      state.set(LOOKS_KEY, looks);
    }
    const target = looks as Y.Map<unknown>;
    for (const [key, look] of Object.entries(set)) target.set(key, toYjs(look));
    for (const key of remove) target.delete(key);
  });
};

const readOutputs = (document: Y.Doc): LookOutputs | null => {
  const outputs = document.getMap().get(OUTPUTS_KEY);
  return outputs instanceof Y.Map ? outputs.toJSON() : null;
};

const writeOutputs = (document: Y.Doc, changed: LookOutputs) => {
  const outputs = document.getMap().get(OUTPUTS_KEY);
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

const adoptLooks = async (organizationId: string, looks: Looks) => {
  for (const [key, look] of Object.entries(looks)) {
    await pool!.query(
      `insert into app_public.organization_looks (organization_id, key, look)
       values ($1, $2, $3::jsonb)
       on conflict do nothing`,
      [organizationId, key, JSON.stringify(look)],
    );
  }
};

export const loadOrganizationLooks = async (
  rootPool: Pool,
  documentName: string,
  document: Y.Doc,
  organizationId: string,
  /** Names the copies of looks that clash on a first sync */
  projectName: string,
) => {
  pool = rootPool;
  ensureListener();
  organizationByDocument.set(documentName, organizationId);
  documents.set(documentName, document);
  try {
    const rows = await fetchRows(organizationId);
    let looks = readLooks(document);
    const firstSync = document.getMap().get(SYNCED_KEY) !== organizationId;

    if (firstSync) {
      const taken = new Set([...Object.keys(looks), ...rows.map((r) => r.key)]);
      const moved = planFirstSync(
        looks,
        readOutputs(document),
        rows,
        projectName,
        newKeyFor(taken),
      );
      if (moved.renamed) {
        const before = looks;
        looks = moved.looks;
        document.transact(() => {
          writeLooks(
            document,
            Object.fromEntries(
              Object.entries(looks).filter(
                ([key, look]) =>
                  stableStringify(before[key]) !== stableStringify(look),
              ),
            ),
            Object.keys(before).filter((key) => !(key in looks)),
          );
          writeOutputs(document, moved.outputs);
        });
      }
    }

    // Only a first sync shares the doc's own looks. Later, one the organization
    // doesn't have was refused or made offline, so it stays in this project
    const { set, remove, adopt } = planLoad(looks, rows, firstSync);
    writeLooks(document, set, remove);
    await adoptLooks(organizationId, adopt);
    if (firstSync) document.getMap().set(SYNCED_KEY, organizationId);
  } catch (err) {
    logger.error({ err }, "organization looks: sync on load failed");
  }
};

const refresh = async (
  organizationId: string,
  key: string,
  sourceProjectId: string | null,
) => {
  const names = [...organizationByDocument]
    .filter(([name, id]) => id === organizationId && name !== sourceProjectId)
    .map(([name]) => name);
  if (names.length === 0) return;

  const [row] = await fetchRows(organizationId, key);
  if (!row) return;
  for (const name of names) {
    const document = documents.get(name);
    if (!document) continue;
    const looks = readLooks(document);
    const { set, remove } = planLoad(
      key in looks ? { [key]: looks[key] } : {},
      [row],
    );
    writeLooks(document, set, remove);
  }
};

const refreshing = new Map<string, Promise<void>>();

let listening = false;
const ensureListener = () => {
  if (listening || !pool) return;
  listening = true;
  listenToChannel(pool, "organization_looks", (payload) => {
    let parsed: { organizationId?: string; key?: string; projectId?: string };
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    const { organizationId, key, projectId = null } = parsed;
    if (!organizationId || !key) return;
    // One at a time per look, so an older read can't land after a newer one
    const id = `${organizationId}:${key}`;
    const next = (refreshing.get(id) ?? Promise.resolve())
      .then(() => refresh(organizationId, key, projectId))
      .catch((err) => {
        logger.error({ err }, "organization looks: refresh failed");
      });
    refreshing.set(id, next);
    void next.then(() => {
      if (refreshing.get(id) === next) refreshing.delete(id);
    });
  });
};

/**
 * Without a doc, only once its doc is destroyed: a quick reload may have
 * registered a new one under the same name
 */
export const forgetOrganizationLooks = (
  documentName: string,
  document: Y.Doc | null = null,
) => {
  const registered = documents.get(documentName);
  if (document && registered !== document) return;
  if (
    !document &&
    (registered as { isDestroyed?: boolean })?.isDestroyed === false
  ) {
    return;
  }
  organizationByDocument.delete(documentName);
  documents.delete(documentName);
};
