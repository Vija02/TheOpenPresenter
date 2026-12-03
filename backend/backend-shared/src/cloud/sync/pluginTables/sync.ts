import { logger } from "@repo/observability";
import { Client } from "urql";

import { WithPgClient } from "../../../types";
import { getUrqlClientFromCloudConnection } from "../../urqlClientFromCloudConnection";
import { UnsupportedByCloud, queryCloud } from "../cloudQuery";
import { MARK_CLOUD_SYNC, type PushChange, type PushResult } from "./cloud";
import {
  CloudSyncTable,
  introspectCloudSyncTables,
  quoteIdent,
  quoteLiteral,
  rowKeySql,
} from "./introspection";
import { applyCloudDeletes, pushLocalChanges } from "./push";

// Not codegen'd: these fields return plugin rows as untyped JSON.
const CLOUD_PLUGIN_TABLE_KEYS = `
  query CloudPluginTableKeys($organizationSlug: String!, $schemaName: String!, $tableName: String!) {
    cloudPluginTableKeys(organizationSlug: $organizationSlug, schemaName: $schemaName, tableName: $tableName)
  }
`;
const CLOUD_PLUGIN_TABLE_ROWS = `
  query CloudPluginTableRows($organizationSlug: String!, $schemaName: String!, $tableName: String!, $keys: JSON!) {
    cloudPluginTableRows(organizationSlug: $organizationSlug, schemaName: $schemaName, tableName: $tableName, keys: $keys)
  }
`;
const CLOUD_PLUGIN_TABLE_PUSH = `
  mutation CloudPluginTablePush($organizationSlug: String!, $schemaName: String!, $tableName: String!, $changes: JSON!) {
    cloudPluginTablePush(organizationSlug: $organizationSlug, schemaName: $schemaName, tableName: $tableName, changes: $changes)
  }
`;

const ROWS_PER_REQUEST = 200;

const CONFLICT_COPY_SUFFIX = " (conflicted copy)";

type CloudConnection = {
  id: string;
  host: string;
  session_cookie: string;
  organization_id: string;
  target_organization_slug: string;
};

type Ctx = {
  withPgClient: WithPgClient;
  urqlClient: Client;
  cloudConnection: CloudConnection;
  table: CloudSyncTable;
  entity: string;
};

type Counts = {
  pulled: number;
  conflicts: number;
  /** Rows deleted here because the cloud deleted them. */
  deletedLocally: number;
  pushed: number;
  /** Changed on the cloud meanwhile; the next pull resolves them. */
  pushRejected: number;
};

type CloudKeys = { key: unknown; updatedAt: string }[];

type SyncOptions = {
  forceResync: boolean;
  deletes?: boolean;
};

/**
 * Two-way sync of every `@cloudSync` plugin table, per table in dependency
 * order: pull what changed on the cloud, apply the cloud's deletes, then push
 * what changed here. Pulling first means a conflict is resolved locally (and a
 * kept copy is pushed) within the same sync.
 *
 * Per-row state in `app_private.cloud_sync_rows` drives all of it: only rows
 * changed on the cloud are downloaded, a row edited only locally is left
 * alone, and a row edited on both sides goes to the table's conflict strategy.
 *
 * Rows keep the cloud's primary key, since project documents refer to plugin
 * rows by id.
 */
export const syncPluginTables = async (
  withPgClient: WithPgClient,
  cloudConnection: CloudConnection,
  options: SyncOptions,
): Promise<Counts & { failedTables: number }> => {
  const { tables, rejected } = await withPgClient((pgClient) =>
    introspectCloudSyncTables(pgClient),
  );
  for (const { schema, table, error } of rejected) {
    logger.warn(
      { schemaName: schema, tableName: table },
      `Plugin table is marked @cloudSync but ${error}; not syncing it`,
    );
  }

  const urqlClient = getUrqlClientFromCloudConnection(cloudConnection);
  const total = {
    pulled: 0,
    conflicts: 0,
    deletedLocally: 0,
    pushed: 0,
    pushRejected: 0,
    failedTables: 0,
  };

  const cloudKeys = tables.map((table) => {
    const keys = fetchCloudKeys(urqlClient, cloudConnection, table);
    // Awaited in turn below; until then, a failure is not unhandled.
    keys.catch(() => {});
    return keys;
  });

  for (const [i, table] of tables.entries()) {
    const entity = `${table.schema}.${table.table}`;
    const log = logger.child({ entity });
    try {
      const counts = await syncCloudPluginTable(
        { withPgClient, urqlClient, cloudConnection, table, entity },
        await cloudKeys[i]!,
        options,
      );
      for (const k of Object.keys(counts) as (keyof Counts)[]) {
        total[k] += counts[k];
      }
      log.debug(counts, "Synced plugin table");
    } catch (err) {
      if (err instanceof UnsupportedByCloud) {
        log.info("Cloud does not support plugin table sync; skipping");
        break;
      }
      log.warn({ err }, "Failed to sync plugin table");
      total.failedTables += 1;
    }
  }

  return total;
};

const cloudVariablesFor = (
  cloudConnection: CloudConnection,
  table: CloudSyncTable,
) => ({
  organizationSlug: cloudConnection.target_organization_slug,
  schemaName: table.schema,
  tableName: table.table,
});

const fetchCloudKeys = async (
  urqlClient: Client,
  cloudConnection: CloudConnection,
  table: CloudSyncTable,
): Promise<CloudKeys> => {
  const { cloudPluginTableKeys } = await queryCloud<{
    cloudPluginTableKeys: CloudKeys;
  }>(
    urqlClient,
    CLOUD_PLUGIN_TABLE_KEYS,
    cloudVariablesFor(cloudConnection, table),
  );
  return cloudPluginTableKeys;
};

const syncCloudPluginTable = async (
  ctx: Ctx,
  cloudKeys: CloudKeys,
  { forceResync, deletes = true }: SyncOptions,
): Promise<Counts> => {
  const { withPgClient, urqlClient, cloudConnection, table, entity } = ctx;
  const cloudVariables = cloudVariablesFor(cloudConnection, table);

  // Compared in Postgres so the cloud's timestamps keep full precision.
  const {
    rows: [diff],
  } = await withPgClient((pgClient) =>
    pgClient.query<{ changed: unknown[] }>(
      `
        with cloud as (
          select * from jsonb_to_recordset($1::jsonb) as k(key jsonb, "updatedAt" timestamptz)
        ),
        state as (
          select * from app_private.cloud_sync_rows
          where cloud_connection_id = $2 and entity = $3
        )
        select coalesce((
          select jsonb_agg(cloud.key) from cloud
          left join state on state.row_key = cloud.key
          where $4 or state.row_key is null
            or state.cloud_updated_at <> cloud."updatedAt"
            or state.pull_deferred
        ), '[]'::jsonb) as changed
      `,
      [JSON.stringify(cloudKeys), cloudConnection.id, entity, forceResync],
    ),
  );

  const counts: Counts = {
    pulled: 0,
    conflicts: 0,
    deletedLocally: 0,
    pushed: 0,
    pushRejected: 0,
  };
  for (let i = 0; i < diff!.changed.length; i += ROWS_PER_REQUEST) {
    const keys = diff!.changed.slice(i, i + ROWS_PER_REQUEST);
    const { cloudPluginTableRows: rows } = await queryCloud<{
      cloudPluginTableRows: Record<string, unknown>[];
    }>(urqlClient, CLOUD_PLUGIN_TABLE_ROWS, { ...cloudVariables, keys });
    if (rows.length === 0) continue;

    const applied = await applyCloudPluginRows(ctx, rows);
    counts.pulled += applied.pulled;
    counts.conflicts += applied.conflicts;
  }

  const scope = {
    withPgClient,
    cloudConnectionId: cloudConnection.id,
    organizationId: cloudConnection.organization_id,
    table,
    entity,
  };
  if (deletes) {
    counts.deletedLocally = await applyCloudDeletes(scope, cloudKeys);
  }

  const pushResult = await pushLocalChanges(
    scope,
    { deletes },
    async (changes) => {
      const { cloudPluginTablePush } = await queryCloud<{
        cloudPluginTablePush: PushResult[];
      }>(
        urqlClient,
        CLOUD_PLUGIN_TABLE_PUSH,
        { ...cloudVariables, changes: changes satisfies PushChange[] },
        "mutation",
      );
      return cloudPluginTablePush;
    },
  );
  counts.pushed = pushResult.pushed;
  counts.pushRejected = pushResult.rejected;
  return counts;
};

type Action = "insert" | "same" | "overwrite" | "conflict";

const applyCloudPluginRows = async (
  { withPgClient, cloudConnection, table, entity }: Ctx,
  pulledRows: Record<string, unknown>[],
): Promise<{ pulled: number; conflicts: number }> => {
  const resolved = await withPgClient((pgClient) =>
    withLocalProjects(
      pgClient,
      table,
      cloudConnection.organization_id,
      pulledRows,
    ),
  );
  if (resolved.length === 0) return { pulled: 0, conflicts: 0 };
  const cloudRows = resolved.map((r) => r.row);

  // The cloud may run a newer plugin version with columns we lack; only write
  // what exists here, and let local defaults fill the rest.
  const columns = Object.keys(cloudRows[0]!).filter(
    (c) => table.columns.includes(c) && !table.localIdentityColumns.includes(c),
  );
  const userColumns = new Set(table.userColumns);
  const incoming = cloudRows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const column of columns) {
      out[column] = userColumns.has(column) ? null : row[column];
    }
    out[table.organizationColumn] = cloudConnection.organization_id;
    return out;
  });

  const target = `${quoteIdent(table.schema)}.${quoteIdent(table.table)}`;
  const org = quoteIdent(table.organizationColumn);
  // Always within this org: with shared ids, the same id can exist under
  // another local org that syncs the same cloud org.
  const keyMatch = [table.organizationColumn, ...table.rowKeyColumns]
    .map((c) => `l.${quoteIdent(c)} = c.${quoteIdent(c)}`)
    .join(" and ");
  // Compared to tell a real edit from a no-op. Org, user references and
  // timestamps always differ between the sides, so they are left out.
  const contentColumns = columns.filter(
    (c) =>
      c !== table.organizationColumn &&
      !userColumns.has(c) &&
      c !== "created_at" &&
      c !== "updated_at",
  );
  const content = (alias: string) =>
    contentColumns.length === 0
      ? `'{}'::jsonb`
      : `jsonb_build_object(${contentColumns
          .map((c) => `${quoteLiteral(c)}, ${alias}.${quoteIdent(c)}`)
          .join(", ")})`;
  const incomingRows = `
    jsonb_array_elements($1::jsonb) with ordinality as e(r, idx)
    cross join lateral jsonb_populate_record(null::${target}, e.r) c
  `;
  // Rows pointing at a row this org does not have (not pulled, or deleted
  // here) are skipped rather than failing the batch on the foreign key. Media
  // arrive in their own job after this one, so theirs can lag a sync behind.
  const referencesPresent =
    [
      ...table.pluginReferences.map((ref) => {
        const column = `c.${quoteIdent(ref.column)}`;
        return `(${column} is null or exists (
          select 1 from ${quoteIdent(ref.schema)}.${quoteIdent(ref.table)} r
          where r.${quoteIdent(ref.keyColumn)} = ${column}
            and r.${quoteIdent(ref.organizationColumn)} = c.${org}
        ))`;
      }),
      ...table.mediaColumns.map((c) => {
        const column = `c.${quoteIdent(c)}`;
        return `(${column} is null or exists (
          select 1 from app_public.medias m where m.id = ${column}
        ))`;
      }),
    ].join(" and ") || "true";

  return withPgClient(async (pgClient) => {
    await pgClient.query("BEGIN");
    try {
      await pgClient.query(MARK_CLOUD_SYNC);
      const params = [JSON.stringify(incoming), cloudConnection.id, entity];

      // Lock first, so a local edit cannot land between classifying and writing.
      await pgClient.query(
        `select 1 from ${incomingRows} join ${target} l on ${keyMatch} for update of l`,
        [params[0]],
      );

      // A deferred reference keeps this side's value until its project arrives
      const deferredIdx = resolved.flatMap((r, i) =>
        r.deferred.length > 0 ? [i + 1] : [],
      );
      if (deferredIdx.length > 0) {
        const { rows: locals } = await pgClient.query<{
          idx: string;
          local: Record<string, unknown>;
        }>(
          `select e.idx, to_jsonb(l) as local from ${incomingRows} join ${target} l on ${keyMatch}`,
          [params[0]],
        );
        const localOf = new Map(locals.map((r) => [Number(r.idx), r.local]));
        for (const idx of deferredIdx) {
          for (const c of resolved[idx - 1]!.deferred) {
            incoming[idx - 1]![c] = localOf.get(idx)?.[c] ?? null;
          }
        }
        params[0] = JSON.stringify(incoming);
      }

      const { rows: classified } = await pgClient.query<{
        idx: string;
        action: Action;
        local_id: string | null;
      }>(
        `
          select e.idx,
            case
              when l.${org} is null then 'insert'
              when ${content("l")} = ${content("c")} then 'same'
              -- Untouched locally since the last sync.
              when s.row_key is not null
                and l.updated_at = s.local_updated_at then 'overwrite'
              -- Edited on both sides, or differing with no sync on record.
              else 'conflict'
            end as action,
            ${table.conflict === "copy" ? `l.${quoteIdent(table.rowKeyColumns[0]!)}::text` : "null"} as local_id
          from ${incomingRows}
          left join ${target} l on ${keyMatch}
          left join app_private.cloud_sync_rows s
            on s.cloud_connection_id = $2 and s.entity = $3
            and s.row_key = ${rowKeySql(table, "c")}
          where ${referencesPresent}
        `,
        params,
      );

      const conflicts = classified.filter((x) => x.action === "conflict");
      if (table.conflict === "copy" && conflicts.length > 0) {
        await keepLocalCopies(
          pgClient,
          table,
          target,
          cloudConnection.organization_id,
          conflicts.map((x) => x.local_id!),
        );
      }

      // The cloud's version takes the row under both strategies; `copy` has
      // already kept the local one.
      const toWrite = classified
        .filter((x) => x.action !== "same")
        .map((x) => incoming[Number(x.idx) - 1]!);
      if (toWrite.length > 0) {
        await upsert(pgClient, table, target, columns, toWrite);
      }

      // Read back after the write, so the pull's own write to `updated_at` is
      // not later mistaken for a local edit.
      await pgClient.query(
        `
          insert into app_private.cloud_sync_rows
            (cloud_connection_id, entity, row_key, cloud_updated_at, local_updated_at,
             pull_deferred, push_deferred)
          select $2, $3, ${rowKeySql(table, "c")}, (e.r->>'updated_at')::timestamptz, l.updated_at,
            e.idx = any($5::bigint[]), false
          from ${incomingRows}
          join ${target} l on ${keyMatch}
          -- Only rows applied or already equal: a skipped one is pulled again.
          where e.idx = any($4::bigint[])
          on conflict (cloud_connection_id, entity, row_key) do update
            set cloud_updated_at = excluded.cloud_updated_at,
                local_updated_at = excluded.local_updated_at,
                pull_deferred = excluded.pull_deferred,
                push_deferred = excluded.push_deferred
        `,
        [...params, classified.map((x) => x.idx), deferredIdx],
      );

      await pgClient.query("COMMIT");
      return { pulled: toWrite.length, conflicts: conflicts.length };
    } catch (err) {
      await pgClient.query("ROLLBACK");
      throw err;
    }
  });
};

/**
 * The cloud's rows with their project references made local. A row naming a
 * project not here yet is left out; with no state recorded, a later sync
 * pulls it again. An optional reference is deferred instead, and the rest of
 * the row applies now.
 */
const withLocalProjects = async (
  pgClient: Parameters<Parameters<WithPgClient>[0]>[0],
  table: CloudSyncTable,
  organizationId: string,
  rows: Record<string, unknown>[],
): Promise<{ row: Record<string, unknown>; deferred: string[] }[]> => {
  if (table.projectColumns.length === 0) {
    return rows.map((row) => ({ row, deferred: [] }));
  }
  const cloudIds = [
    ...new Set(
      rows.flatMap((row) =>
        table.projectColumns
          .map((c) => row[c])
          .filter((id): id is string => typeof id === "string"),
      ),
    ),
  ];
  const { rows: projects } = await pgClient.query<{
    cloud_id: string;
    id: string;
  }>(
    `select cloud_project_id::text as cloud_id, id::text as id
     from app_public.projects
     where organization_id = $1 and cloud_project_id = any($2::uuid[])`,
    [organizationId, cloudIds],
  );
  const localId = new Map(projects.map((p) => [p.cloud_id, p.id]));
  return rows.flatMap((row) => {
    const out = { ...row };
    const deferred: string[] = [];
    for (const c of table.projectColumns) {
      if (typeof out[c] !== "string") continue;
      const id = localId.get(out[c] as string);
      if (id) out[c] = id;
      else if (table.deferrableProjectColumns.includes(c)) deferred.push(c);
      else return [];
    }
    return [{ row: out, deferred }];
  });
};

/** Keep the local side of each conflict as a new row with a fresh key. */
const keepLocalCopies = async (
  pgClient: Parameters<Parameters<WithPgClient>[0]>[0],
  table: CloudSyncTable,
  target: string,
  organizationId: string,
  localIds: string[],
) => {
  const keyColumn = table.rowKeyColumns[0]!;
  const [labelColumn, labelField] = table.copyLabelColumn?.split(".") ?? [];
  const suffix = quoteLiteral(CONFLICT_COPY_SUFFIX);
  // Left to defaults: a new key, and trigger-stamped timestamps.
  const copyColumns = table.columns.filter(
    (c) => c !== keyColumn && c !== "created_at" && c !== "updated_at",
  );
  const select = copyColumns.map((c) => {
    const column = quoteIdent(c);
    if (c !== labelColumn) return column;
    if (!labelField) return `${column} || ${suffix}`;
    const field = quoteLiteral(labelField);
    return `jsonb_set(${column}, array[${field}], to_jsonb(coalesce(${column}->>${field}, '') || ${suffix}))`;
  });
  await pgClient.query(
    `
      insert into ${target} (${copyColumns.map(quoteIdent).join(", ")})
      select ${select.join(", ")} from ${target}
      where ${quoteIdent(table.organizationColumn)} = $1
        and ${quoteIdent(keyColumn)}::text = any($2)
    `,
    [organizationId, localIds],
  );
};

const upsert = async (
  pgClient: Parameters<Parameters<WithPgClient>[0]>[0],
  table: CloudSyncTable,
  target: string,
  columns: string[],
  rows: Record<string, unknown>[],
) => {
  const org = quoteIdent(table.organizationColumn);
  const columnList = columns.map(quoteIdent).join(", ");
  // User references are cleared on insert, but an existing row keeps its own:
  // they point at this instance's users.
  const updateColumns = columns.filter(
    (c) => !table.keyColumns.includes(c) && !table.userColumns.includes(c),
  );
  const onConflict =
    updateColumns.length === 0
      ? "do nothing"
      : `do update set ${updateColumns
          .map((c) => `${quoteIdent(c)} = excluded.${quoteIdent(c)}`)
          .join(", ")}
        -- A row with this id in another local org means two local orgs
        -- share one cloud org. Never move rows between them.
        where existing.${org} = excluded.${org}`;

  // Triggers run on purpose: `updated_at` takes the local clock, and plugins'
  // change notifications refresh open documents.
  await pgClient.query(
    `
      insert into ${target} as existing (${columnList})
      select ${columnList} from jsonb_populate_recordset(null::${target}, $1)
      on conflict (${table.keyColumns.map(quoteIdent).join(", ")}) ${onConflict}
    `,
    [JSON.stringify(rows)],
  );
};
