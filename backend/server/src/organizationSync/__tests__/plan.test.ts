import { describe, expect, it } from "vitest";

import { planFirstSync, planLoad, stableStringify } from "../plan";

const stage = { name: "Stage", base: "confidence", plugins: {} };

describe("stableStringify", () => {
  it("ignores key order, like jsonb", () => {
    expect(
      stableStringify({ b: 1, a: { d: [1, { f: 2, e: 1 }], c: null } }),
    ).toBe(stableStringify({ a: { c: null, d: [1, { e: 1, f: 2 }] }, b: 1 }));
  });
});

describe("planLoad", () => {
  it("takes the organization's version, and drops deleted looks", () => {
    expect(
      planLoad(
        {
          "confidence-a": { ...stage, name: "Old name" },
          "confidence-b": stage,
          "confidence-c": stage,
        },
        [
          { key: "confidence-a", value: stage, deleted: false },
          { key: "confidence-b", value: stage, deleted: true },
          { key: "overlay-a", value: { plugins: {} }, deleted: false },
          { key: "confidence-c", value: stage, deleted: false },
        ],
      ),
    ).toEqual({
      set: { "confidence-a": stage, "overlay-a": { plugins: {} } },
      remove: ["confidence-b"],
      adopt: {},
    });
  });

  it("adopts looks the organization doesn't have, only on a first sync", () => {
    expect(planLoad({ "confidence-a": stage }, [], true)).toEqual({
      set: {},
      remove: [],
      adopt: { "confidence-a": stage },
    });
    expect(planLoad({ "confidence-a": stage }, []).adopt).toEqual({});
  });
});

describe("planFirstSync", () => {
  const big = { ...stage, plugins: { slides: { big: true } } };
  const keys = () => {
    let n = 0;
    return (prefix: string) => `${prefix}-new${++n}`;
  };
  const host = (look: string | null) => ({ type: "host", look });

  it("moves a look that shows differently under the same key, and what uses it", () => {
    const result = planFirstSync(
      {
        "confidence-2": big,
        "confidence-3": { ...stage, base: "confidence-2" },
      },
      { "2": { layout: { elements: [host("confidence-2"), host(null)] } } },
      [{ key: "confidence-2", value: stage, deleted: false }],
      "Sunday",
      keys(),
    );
    expect(result.looks).toEqual({
      "confidence-new1": { ...big, name: "Stage (Sunday)" },
      "confidence-3": { ...stage, base: "confidence-new1" },
    });
    expect(result.outputs).toEqual({
      "2": { layout: { elements: [host("confidence-new1"), host(null)] } },
    });
  });

  it("keeps a look that only differs in name or on/off", () => {
    const result = planFirstSync(
      { "confidence-2": { ...stage, name: "Other", hidden: true } },
      null,
      [{ key: "confidence-2", value: stage, deleted: false }],
      "Sunday",
      keys(),
    );
    expect(result.renamed).toBe(false);
  });

  it("copies a changed built-in look, and points its users at the copy", () => {
    const own = { plugins: { slides: { big: true } } };
    const result = planFirstSync(
      { main: own, "main-x": { name: "Mine", base: "main", plugins: {} } },
      { "1": { layout: { elements: [host(null)] } } },
      [{ key: "main", value: { plugins: {} }, deleted: false }],
      "Sunday",
      keys(),
    );
    expect(result.looks).toEqual({
      main: own,
      "main-new1": {
        name: "Main (Sunday)",
        base: "main",
        plugins: own.plugins,
        styles: null,
      },
      "main-x": { name: "Mine", base: "main-new1", plugins: {} },
    });
    expect(result.outputs).toEqual({
      "1": { layout: { elements: [host("main-new1")] } },
    });
  });
});
