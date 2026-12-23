import { describe, expect, it } from "vitest";

import { steer } from "./steer";

describe("steer", () => {
  it("plays at the replay's speed when in step", () => {
    expect(steer(0.01, 1)).toEqual({ seek: false, rate: 1 });
    expect(steer(-0.01, 2)).toEqual({ seek: false, rate: 2 });
  });

  it("slows down when ahead and speeds up when behind", () => {
    expect(steer(0.1, 1).rate).toBeCloseTo(0.95);
    expect(steer(-0.1, 1).rate).toBeCloseTo(1.05);
  });

  it("catches up by at most a tenth", () => {
    expect(steer(-0.7, 1)).toEqual({ seek: false, rate: 1.1 });
    expect(steer(0.7, 1)).toEqual({ seek: false, rate: 0.9 });
  });

  it("jumps when too far off to catch up", () => {
    expect(steer(1.5, 1).seek).toBe(true);
    expect(steer(-1.5, 1).seek).toBe(true);
    // Twice as fast, a second of the replay is two of the video
    expect(steer(1.5, 2).seek).toBe(false);
  });

  it("scales with the replay's speed", () => {
    expect(steer(-0.2, 2).rate).toBeCloseTo(2 * 1.05);
  });

  it("returns to the replay's speed exactly once in step", () => {
    expect(steer(0.019, 1).rate).toBe(1);
    expect(steer(0.021, 1).rate).toBe(0.99);
  });

  it("never asks for more than browsers play", () => {
    expect(steer(-1, 16).rate).toBe(16);
  });
});
