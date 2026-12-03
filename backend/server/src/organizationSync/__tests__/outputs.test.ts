import { createConfidenceOutput, createSimpleOutputLayout } from "@repo/layout";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

import { planOutputsFirstSync } from "../outputsPlan";

let notify: (payload: string) => void = () => {};

vi.mock("@repo/observability", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));
vi.mock("@repo/base-plugin/server", () => {
  const toYjs = (value: any): any => {
    if (Array.isArray(value)) {
      const arr = new Y.Array();
      arr.push(value.map(toYjs));
      return arr;
    }
    if (value !== null && typeof value === "object") {
      const map = new Y.Map();
      for (const [k, v] of Object.entries(value)) map.set(k, toYjs(v));
      return map;
    }
    return value;
  };
  return {
    toYjs,
    listenToChannel: (_pool: unknown, _channel: string, cb: any) => {
      notify = cb;
      return () => {};
    },
  };
});

const { loadOrganizationOutputs, forgetOrganizationOutputs } = await import(
  "../outputs"
);

type Row = { output: unknown; deleted: boolean };
const rows = new Map<string, Row>();
const screenUpdates: unknown[][] = [];
const ORG = "org";

/** Stand-in database */
const pool = {
  query: async (sql: string, params: any[]) => {
    if (sql.includes("select key, output as value")) {
      const key = params[1];
      return {
        rows: [...rows]
          .filter(([k]) => key === null || k === key)
          .map(([k, row]) => ({
            key: k,
            value: structuredClone(row.output),
            deleted: row.deleted,
          })),
      };
    }
    if (sql.includes("update app_public.screens")) {
      screenUpdates.push(params);
      return { rowCount: 1 };
    }
    const [, key, json] = params;
    if (!rows.has(key))
      rows.set(key, { output: JSON.parse(json), deleted: false });
    return { rowCount: 1 };
  },
} as any;

const main = { name: "Main", layout: createSimpleOutputLayout() };
const confidence = createConfidenceOutput();

const openProject = async (
  name: string,
  outputs: Record<string, unknown> | null,
) => {
  const doc = new Y.Doc();
  if (outputs) {
    const map = new Y.Map();
    for (const [id, output] of Object.entries(outputs)) {
      map.set(id, new Y.Map(Object.entries(output as object)));
    }
    doc.getMap().set("outputs", map);
  }
  await loadOrganizationOutputs(pool, name, doc, ORG, name);
  return doc;
};

const outputsOf = (doc: Y.Doc) =>
  (doc.getMap().get("outputs") as Y.Map<any>).toJSON() as Record<
    string,
    { name: string }
  >;
const namesOf = (doc: Y.Doc) =>
  Object.values(outputsOf(doc))
    .map((output) => output.name)
    .sort();

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  rows.clear();
  screenUpdates.length = 0;
});
afterEach(() => {
  forgetOrganizationOutputs("sunday");
  forgetOrganizationOutputs("wednesday");
});

describe("organization outputs sync", () => {
  it("shares a project's outputs under one id, keeping Main as 1", async () => {
    const sunday = await openProject("sunday", { "1": main, "2": confidence });
    const ids = Object.keys(outputsOf(sunday));
    expect(ids).toContain("1");
    const stageId = ids.find((id) => id !== "1")!;
    expect(stageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows.get(stageId)?.output).toMatchObject({
      name: "Confidence monitor",
    });
    expect(screenUpdates).toEqual([["sunday", "2", stageId]]);

    // Same output, numbered differently in another project
    const wednesday = await openProject("wednesday", {
      "1": main,
      "3": confidence,
    });
    expect(Object.keys(outputsOf(wednesday)).sort()).toEqual(
      ["1", stageId].sort(),
    );
    expect(rows.size).toBe(2);
  });

  it("gives a new project the organization's outputs only", async () => {
    await openProject("sunday", null);
    const [stageId] = [...rows.keys()].filter((key) => key !== "1");
    rows.get(stageId!)!.deleted = true;

    const wednesday = await openProject("wednesday", null);
    expect(namesOf(wednesday)).toEqual(["Main"]);
  });

  it("keeps both outputs when two projects had the same name", async () => {
    await openProject("sunday", { "1": main, "2": confidence });
    const lobby = {
      ...confidence,
      layout: createSimpleOutputLayout({ look: "overlay" }),
    };
    const wednesday = await openProject("wednesday", { "1": main, "2": lobby });
    expect(namesOf(wednesday)).toEqual([
      "Confidence monitor",
      "Confidence monitor (wednesday)",
      "Main",
    ]);
  });

  it("takes the organization's Main, keeping a different one as a copy", async () => {
    await openProject("sunday", { "1": main });
    const ownMain = {
      name: "Main",
      layout: createSimpleOutputLayout({ followOverlay: false }),
    };
    const wednesday = await openProject("wednesday", { "1": ownMain });
    const outputs = outputsOf(wednesday) as Record<string, any>;
    expect(outputs["1"]).toMatchObject({ name: "Main" });
    expect(outputs["1"].layout).toEqual(main.layout);
    const copy = Object.entries(outputs).find(([id]) => id !== "1")!;
    expect(copy[1].name).toBe("Main (wednesday)");
    expect(copy[1].layout).toEqual(ownMain.layout);
    expect(rows.get(copy[0])?.output).toMatchObject({
      name: "Main (wednesday)",
    });
  });

  it("runs the first sync once per organization, for cloud-synced docs", async () => {
    const sunday = await openProject("sunday", { "1": main });
    // The cloud's organization opens the same doc
    await loadOrganizationOutputs(pool, "sunday", sunday, "cloud", "sunday");
    rows.get("1")!.output = {
      ...main,
      layout: createSimpleOutputLayout({ followOverlay: false }),
    };

    // Not a first sync again, so Main isn't kept as a copy
    await loadOrganizationOutputs(pool, "sunday", sunday, ORG, "sunday");
    expect(namesOf(sunday)).toEqual(["Main"]);
  });

  it("updates open projects, and removes deleted outputs", async () => {
    const sunday = await openProject("sunday", { "1": main, "2": confidence });
    const wednesday = await openProject("wednesday", null);
    const stageId = Object.keys(outputsOf(sunday)).find((id) => id !== "1")!;

    rows.set(stageId, {
      output: { ...confidence, name: "Stage" },
      deleted: false,
    });
    notify(
      JSON.stringify({
        organizationId: ORG,
        key: stageId,
        projectId: "sunday",
      }),
    );
    await settle();
    expect(outputsOf(wednesday)[stageId]?.name).toBe("Stage");
    expect(outputsOf(sunday)[stageId]?.name).toBe("Confidence monitor");

    rows.get(stageId)!.deleted = true;
    notify(JSON.stringify({ organizationId: ORG, key: stageId }));
    await settle();
    expect(namesOf(sunday)).toEqual(["Main"]);
    expect(namesOf(wednesday)).toEqual(["Main"]);
  });
});

describe("planOutputsFirstSync", () => {
  it("matches by name first, so two alike outputs stay apart", () => {
    const layout = confidence.layout;
    const rowsList = [
      { key: "front", value: { name: "Front", layout }, deleted: false },
      { key: "back", value: { name: "Back", layout }, deleted: false },
    ];
    const { outputs, renames } = planOutputsFirstSync(
      {
        "2": { name: "Confidence", layout },
        "3": { name: "Back", layout },
      },
      rowsList,
      "sunday",
      () => "new",
      0,
    );
    expect(renames).toEqual(
      new Map([
        ["3", "back"],
        ["2", "front"],
      ]),
    );
    expect(Object.keys(outputs).sort()).toEqual(["back", "front"]);
  });

  it("leaves out a missing name, since undefined can't go into the doc", () => {
    const { outputs } = planOutputsFirstSync(
      { "2": { layout: confidence.layout } },
      [],
      "sunday",
      () => "new",
      0,
    );
    expect("name" in outputs.new!).toBe(false);
  });
});
