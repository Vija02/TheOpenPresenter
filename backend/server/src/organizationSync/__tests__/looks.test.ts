import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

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

const { loadOrganizationLooks, forgetOrganizationLooks } = await import(
  "../looks"
);

type Row = { look: unknown; deleted: boolean };
const rows = new Map<string, Row>();
const ORG = "org";

/** Stand-in database */
const pool = {
  query: async (sql: string, params: any[]) => {
    if (sql.includes("select key, look as value")) {
      const key = params[1];
      return {
        rows: [...rows]
          .filter(([k]) => key === null || k === key)
          .map(([k, row]) => ({
            key: k,
            value: structuredClone(row.look),
            deleted: row.deleted,
          })),
      };
    }
    const [, key, json] = params;
    if (!rows.has(key))
      rows.set(key, { look: JSON.parse(json), deleted: false });
    return { rowCount: 1 };
  },
} as any;

/** What save_organization_look does, with its notify */
const saveFrom = (projectId: string | null, key: string, look: unknown) => {
  rows.set(key, { look, deleted: false });
  notify(JSON.stringify({ organizationId: ORG, key, projectId }));
};

const stage = { name: "Stage", base: "confidence", plugins: {} };

const toMap = (value: object): Y.Map<unknown> =>
  new Y.Map(
    Object.entries(value).map(([k, v]) => [
      k,
      v && typeof v === "object" ? toMap(v) : v,
    ]),
  );

const openProject = async (
  name: string,
  looks: Record<string, unknown>,
  doc = new Y.Doc(),
) => {
  doc.getMap().set("looks", toMap(looks));
  await loadOrganizationLooks(pool, name, doc, ORG, name);
  return doc;
};

const nameIn = (doc: Y.Doc, key: string) =>
  (doc.getMap().get("looks") as Y.Map<any>).toJSON()[key]?.name;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => rows.clear());
afterEach(() => {
  forgetOrganizationLooks("sunday");
  forgetOrganizationLooks("wednesday");
});

describe("organization looks sync", () => {
  it("adopts a project's looks, for projects opened later", async () => {
    await openProject("sunday", { "confidence-a": stage });
    expect(rows.get("confidence-a")?.look).toEqual(stage);

    const wednesday = await openProject("wednesday", {});
    expect(nameIn(wednesday, "confidence-a")).toBe("Stage");
  });

  it("keeps both looks when two projects had the same key", async () => {
    await openProject("sunday", { "confidence-2": stage });
    const big = { ...stage, plugins: { slides: {} } };
    const doc = new Y.Doc();
    doc.getMap().set("outputs", new Y.Map());
    const wednesday = await openProject(
      "wednesday",
      { "confidence-2": big },
      doc,
    );

    const looks = (wednesday.getMap().get("looks") as Y.Map<any>).toJSON();
    expect(looks["confidence-2"]).toEqual(stage);
    const moved = Object.keys(looks).find((key) => key !== "confidence-2")!;
    expect(looks[moved].name).toBe("Stage (wednesday)");
    expect(rows.get(moved)?.look).toEqual(looks[moved]);
  });

  it("keeps a look made after the first sync in its project only", async () => {
    const sunday = await openProject("sunday", {});
    forgetOrganizationLooks("sunday");
    const looks = new Y.Map();
    looks.set("confidence-z", new Y.Map([["name", "Refused"]]));
    sunday.getMap().set("looks", looks);
    await loadOrganizationLooks(pool, "sunday", sunday, ORG, "sunday");

    expect(rows.has("confidence-z")).toBe(false);
    expect(nameIn(sunday, "confidence-z")).toBe("Refused");
  });

  it("isn't forgotten by an old unload once reloaded", async () => {
    const sunday = await openProject("sunday", {});
    (sunday as any).isDestroyed = false;
    forgetOrganizationLooks("sunday");
    saveFrom(null, "confidence-a", stage);
    await settle();
    expect(nameIn(sunday, "confidence-a")).toBe("Stage");
    (sunday as any).isDestroyed = true;
  });

  it("updates open projects, except the one it was saved from", async () => {
    const sunday = await openProject("sunday", { "confidence-a": stage });
    const wednesday = await openProject("wednesday", {});

    // Sunday already has a newer edit than this save
    (
      (sunday.getMap().get("looks") as Y.Map<any>).get(
        "confidence-a",
      ) as Y.Map<any>
    ).set("name", "Back stage 2");
    saveFrom("sunday", "confidence-a", { ...stage, name: "Back stage" });
    await settle();

    expect(nameIn(wednesday, "confidence-a")).toBe("Back stage");
    expect(nameIn(sunday, "confidence-a")).toBe("Back stage 2");

    // From the settings page
    saveFrom(null, "confidence-a", { ...stage, name: "Settings" });
    await settle();
    expect(nameIn(sunday, "confidence-a")).toBe("Settings");
  });

  it("removes a deleted look from open projects, and doesn't adopt it back", async () => {
    const sunday = await openProject("sunday", { "confidence-a": stage });
    rows.get("confidence-a")!.deleted = true;
    notify(JSON.stringify({ organizationId: ORG, key: "confidence-a" }));
    await settle();
    expect(nameIn(sunday, "confidence-a")).toBeUndefined();

    const stale = await openProject("wednesday", { "confidence-a": stage });
    expect(nameIn(stale, "confidence-a")).toBeUndefined();
  });
});
