import { describe, expect, it } from "vitest";

import { pageTo, pan, ticks, zoom } from "./timelineView";

const whole = { from: 1_000_000, to: 1_100_000 };

describe("zoom", () => {
  it("keeps the time under the pointer in place", () => {
    expect(zoom(whole, whole, 2, 1_050_000)).toEqual({
      from: 1_025_000,
      to: 1_075_000,
    });
  });

  it("stops at the whole recording, and at ten seconds", () => {
    const view = { from: 1_025_000, to: 1_075_000 };
    expect(zoom(whole, view, 0.1, 1_030_000)).toEqual(whole);
    const close = zoom(whole, view, 1000, 1_050_000);
    expect(close.to - close.from).toBe(10_000);
  });

  it("can't zoom into a recording shorter than that", () => {
    const short = { from: 0, to: 4_000 };
    expect(zoom(short, short, 4, 2_000)).toEqual(short);
  });
});

describe("pan and pageTo", () => {
  it("stay inside the recording", () => {
    const view = { from: 1_010_000, to: 1_030_000 };
    expect(pan(whole, view, -50_000).from).toBe(whole.from);
    expect(pageTo(whole, view, 1_099_000).to).toBe(whole.to);
    expect(pageTo(whole, view, 1_050_000).from).toBe(1_048_000);
  });
});

describe("ticks", () => {
  it("are round times since the start", () => {
    const view = { from: 1_012_000, to: 1_032_000 };
    expect(ticks(whole, view, 4).map((t) => t.elapsed)).toEqual([
      15_000, 20_000, 25_000, 30_000,
    ]);
  });
});
