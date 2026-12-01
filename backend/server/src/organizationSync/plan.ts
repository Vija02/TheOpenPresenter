import { BUILT_IN_LOOK_KEYS, MAIN_LOOK_KEY } from "@repo/base-types";

export type LookRow = {
  key: string;
  look: unknown;
  deleted: boolean;
};

type Look = {
  name?: string | null;
  base?: string | null;
  plugins?: unknown;
  styles?: unknown;
  hidden?: boolean | null;
};
type Looks = Record<string, unknown>;

type OutputElement = { type?: string; look?: string | null };
export type LookOutputs = Record<
  string,
  { layout?: { elements?: OutputElement[] } }
>;

/** Sorted keys, since jsonb reorders them */
export const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};

const same = (a: unknown, b: unknown) =>
  stableStringify(a) === stableStringify(b);

/** Makes the doc match the organization. Only adopts the doc's own looks on its first sync */
export const planLoad = (doc: Looks, rows: LookRow[], adoptOwn = false) => {
  const set: Looks = {};
  const remove: string[] = [];
  const adopt: Looks = {};
  const known = new Set(rows.map((row) => row.key));

  for (const row of rows) {
    if (row.deleted) {
      if (row.key in doc) remove.push(row.key);
    } else if (!(row.key in doc) || !same(doc[row.key], row.look)) {
      set[row.key] = row.look;
    }
  }
  if (adoptOwn) {
    for (const [key, look] of Object.entries(doc)) {
      if (!known.has(key)) adopt[key] = look;
    }
  }
  return { set, remove, adopt };
};

const BUILT_IN_NAMES = new Map(
  BUILT_IN_LOOK_KEYS.map(({ key, name }) => [key, name]),
);

/** What a clash is decided on. Name and on/off just take the organization's */
const shown = (look: unknown) => {
  const { base, plugins, styles } = (look ?? {}) as Look;
  return { base: base ?? null, plugins: plugins ?? {}, styles: styles ?? {} };
};

/**
 * Before looks were shared, keys were numbered per project, so a key can be a
 * different look in each. On a project's first sync, its look that shows
 * differently from the organization's moves to a new key, and what uses it
 * follows. A built-in look can't move, so it gets a copy instead
 */
export const planFirstSync = (
  doc: Looks,
  outputs: LookOutputs | null,
  rows: LookRow[],
  projectName: string,
  newKey: (prefix: string) => string,
) => {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const looks = structuredClone(doc) as Record<string, Look>;
  const renames = new Map<string, string>();

  for (const [key, look] of Object.entries(doc) as [string, Look][]) {
    const row = byKey.get(key);
    if (!row || same(shown(look), shown(row.look))) continue;
    const builtInName = BUILT_IN_NAMES.get(key);
    const next = newKey(builtInName ? key : key.replace(/-[^-]+$/, ""));
    renames.set(key, next);
    if (builtInName) {
      looks[next] = {
        name: `${builtInName} (${projectName})`,
        base: key,
        plugins: look.plugins ?? {},
        styles: look.styles ?? null,
      };
    } else {
      looks[next] = { ...look, name: `${look.name || key} (${projectName})` };
      delete looks[key];
    }
  }
  if (renames.size === 0) return { looks: doc, outputs: {}, renamed: false };

  for (const [key, look] of Object.entries(looks)) {
    const base = look.base;
    // A built-in's copy still starts from the built-in
    if (base && renames.has(base) && renames.get(base) !== key) {
      look.base = renames.get(base);
    }
  }
  const changedOutputs: LookOutputs = {};
  for (const [id, output] of Object.entries(outputs ?? {})) {
    let changed = false;
    const copy = structuredClone(output);
    for (const element of copy.layout?.elements ?? []) {
      if (element.type !== "host") continue;
      const next = renames.get(element.look ?? MAIN_LOOK_KEY);
      if (next) {
        element.look = next;
        changed = true;
      }
    }
    if (changed) changedOutputs[id] = copy;
  }
  return { looks: looks as Looks, outputs: changedOutputs, renamed: true };
};
