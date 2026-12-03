import { MAIN_OUTPUT_ID } from "@repo/layout";

import { Row, stableStringify } from "./plan";

type Output = { name?: string; layout?: unknown; createdAt?: number };
type Outputs = Record<string, Output>;

const isNumbered = (id: string) => /^\d+$/.test(id);

/**
 * Numbered (per-project) outputs take the id of a matching organization
 * output, or a new one. A Main that differs is kept as a copy
 */
export const planOutputsFirstSync = (
  doc: Outputs,
  rows: Row[],
  projectName: string,
  newId: () => string,
  now: number,
) => {
  const live = rows.filter((row) => !row.deleted && !isNumbered(row.key));
  const used = new Set<string>();
  const names = new Set(live.map((row) => (row.value as Output).name));
  const outputs: Outputs = {};
  const renames = new Map<string, string>();
  let order = 0;

  const find = (output: Output, withName: boolean) =>
    live.find((row) => {
      if (used.has(row.key)) return false;
      const value = row.value as Output;
      return (
        stableStringify(value.layout) === stableStringify(output.layout) &&
        (!withName || value.name === output.name)
      );
    });

  const numbered = Object.keys(doc)
    .filter((id) => id !== MAIN_OUTPUT_ID && isNumbered(id))
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  // Same name first, so a renamed one can't take another's
  const matches = new Map<string, Row>();
  for (const withName of [true, false]) {
    for (const id of numbered) {
      if (matches.has(id)) continue;
      const row = find(doc[id]!, withName);
      if (row) {
        used.add(row.key);
        matches.set(id, row);
      }
    }
  }

  for (const [id, output] of Object.entries(doc)) {
    if (!numbered.includes(id)) outputs[id] = output;
  }
  for (const id of numbered) {
    const output = doc[id]!;
    const match = matches.get(id);
    if (match) {
      outputs[match.key] = match.value as Output;
      renames.set(id, match.key);
      continue;
    }
    const key = newId();
    const name =
      output.name && names.has(output.name)
        ? `${output.name} (${projectName})`
        : output.name;
    names.add(name);
    outputs[key] = {
      ...output,
      ...(name !== undefined && { name }),
      createdAt: output.createdAt ?? now + order++,
    };
    renames.set(id, key);
  }

  const main = doc[MAIN_OUTPUT_ID];
  const orgMain = rows.find((row) => row.key === MAIN_OUTPUT_ID);
  if (
    main &&
    orgMain &&
    stableStringify(main.layout) !==
      stableStringify((orgMain.value as Output).layout)
  ) {
    outputs[newId()] = {
      ...main,
      name: `${main.name || "Main"} (${projectName})`,
      createdAt: now + order++,
    };
  }
  return { outputs, renames };
};
