import { describe, expect, it } from "vitest";

import { frameGrid } from "./multitrack";

describe("frameGrid", () => {
  // Opus in WebM, as Chrome decodes it: 312 samples of pre-skip trimmed
  // from the first 20 ms frame, then stamps rounded to the millisecond
  const timeOf = frameGrid(-0.0005, 648 / 48000, 0.02);

  it("starts the file at 0", () => {
    expect(timeOf(-0.0005)).toBeCloseTo(0, 9);
  });

  it("puts rounded stamps back on the frame grid", () => {
    expect(timeOf(0.013)).toBeCloseTo(0.0135, 9);
    expect(timeOf(30.113)).toBeCloseTo(30.1135, 9);
    expect(timeOf(30.114)).toBeCloseTo(30.1135, 9);
  });

  it("leaves exact stamps alone", () => {
    const flac = frameGrid(0, 0.096, 0.096);
    expect(flac(30.048)).toBeCloseTo(30.048, 9);
  });

  it("only shifts stamps far off the grid", () => {
    expect(timeOf(1.004)).toBeCloseTo(1.0045, 9);
  });
});
