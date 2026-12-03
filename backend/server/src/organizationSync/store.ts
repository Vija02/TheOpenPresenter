import { listenToChannel, toYjs } from "@repo/base-plugin/server";
import { logger } from "@repo/observability";
import { Pool } from "pg";
import * as Y from "yjs";

import { Row, planLoad } from "./plan";

export type Entries = Record<string, unknown>;

type StoreOptions = {
  table: string;
  column: string;
  docKey: string;
  /**
   * Root map key prefix, as `<prefix>:<organizationId>`: one per organization,
   * since a cloud-synced doc is synced by both sides' organizations
   */
  syncedKey: string;
  channel: string;
  label: string;
};

export type FirstSyncContext = {
  pool: Pool;
  document: Y.Doc;
  documentName: string;
  organizationId: string;
  projectName: string;
  rows: Row[];
  entries: Entries;
};

/** An organization's rows, kept copied into its open project docs */
export const createOrganizationStore = ({
  table,
  column,
  docKey,
  syncedKey,
  channel,
  label,
}: StoreOptions) => {
  let pool: Pool | null = null;
  /** Open projects, by document name (the project id) */
  const organizationByDocument = new Map<string, string>();
  const documents = new Map<string, Y.Doc>();

  const fetchRows = async (
    organizationId: string,
    key: string | null = null,
  ): Promise<Row[]> => {
    const { rows } = await pool!.query<Row>(
      `select key, ${column} as value, deleted_at is not null as deleted
         from app_public.${table}
        where organization_id = $1 and ($2::text is null or key = $2)
        order by created_at, key`,
      [organizationId, key],
    );
    return rows;
  };

  const read = (document: Y.Doc): Entries => {
    const map = document.getMap().get(docKey);
    return map instanceof Y.Map ? map.toJSON() : {};
  };

  const write = (document: Y.Doc, set: Entries, remove: string[]) => {
    if (Object.keys(set).length === 0 && remove.length === 0) return;
    const state = document.getMap();
    document.transact(() => {
      let map = state.get(docKey);
      if (!(map instanceof Y.Map)) {
        map = new Y.Map();
        state.set(docKey, map);
      }
      const target = map as Y.Map<unknown>;
      for (const [key, value] of Object.entries(set)) {
        target.set(key, toYjs(value));
      }
      for (const key of remove) target.delete(key);
    });
  };

  const adopt = async (organizationId: string, entries: Entries) => {
    for (const [key, value] of Object.entries(entries)) {
      await pool!.query(
        `insert into app_public.${table} (organization_id, key, ${column})
         values ($1, $2, $3::jsonb)
         on conflict do nothing`,
        [organizationId, key, JSON.stringify(value)],
      );
    }
  };

  const load = async (
    rootPool: Pool,
    documentName: string,
    document: Y.Doc,
    organizationId: string,
    projectName: string,
    firstSync?: (context: FirstSyncContext) => Promise<Entries> | Entries,
  ) => {
    pool = rootPool;
    ensureListener();
    organizationByDocument.set(documentName, organizationId);
    documents.set(documentName, document);
    try {
      const rows = await fetchRows(organizationId);
      let entries = read(document);
      const synced = `${syncedKey}:${organizationId}`;
      const isFirstSync = document.getMap().get(synced) !== true;
      if (isFirstSync && firstSync) {
        entries = await firstSync({
          pool: rootPool,
          document,
          documentName,
          organizationId,
          projectName,
          rows,
          entries,
        });
      }

      // Later, an entry the organization lacks was refused, so it stays here
      const { set, remove, adopt: own } = planLoad(entries, rows, isFirstSync);
      write(document, set, remove);
      await adopt(organizationId, own);
      if (isFirstSync) document.getMap().set(synced, true);
    } catch (err) {
      logger.error({ err }, `organization ${label}: sync on load failed`);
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
      const entries = read(document);
      const { set, remove } = planLoad(
        key in entries ? { [key]: entries[key] } : {},
        [row],
      );
      write(document, set, remove);
    }
  };

  const refreshing = new Map<string, Promise<void>>();

  let listening = false;
  const ensureListener = () => {
    if (listening || !pool) return;
    listening = true;
    listenToChannel(pool, channel, (payload) => {
      let parsed: { organizationId?: string; key?: string; projectId?: string };
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      const { organizationId, key, projectId = null } = parsed;
      if (!organizationId || !key) return;
      // One at a time per key, so an older read can't land after a newer one
      const id = `${organizationId}:${key}`;
      const next = (refreshing.get(id) ?? Promise.resolve())
        .then(() => refresh(organizationId, key, projectId))
        .catch((err) => {
          logger.error({ err }, `organization ${label}: refresh failed`);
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
  const forget = (documentName: string, document: Y.Doc | null = null) => {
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

  return { load, forget, read, write };
};
