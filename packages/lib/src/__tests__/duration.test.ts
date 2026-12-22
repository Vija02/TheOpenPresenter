import { describe, expect, it } from "vitest";

import { formatDuration, parseDurationText } from "../duration";

describe("parseDurationText", () => {
  it("reads seconds, minutes and hours", () => {
    expect(parseDurationText("45")).toBe(45);
    expect(parseDurationText("3:55")).toBe(235);
    expect(parseDurationText(" 1:02:03 ")).toBe(3723);
  });

  it("ignores anything that isn't a duration", () => {
    expect(parseDurationText("LIVE")).toBeUndefined();
    expect(parseDurationText("")).toBeUndefined();
    expect(parseDurationText(undefined)).toBeUndefined();
    expect(parseDurationText("1.5")).toBeUndefined();
  });
});

describe("formatDuration", () => {
  it("pads minutes and seconds", () => {
    expect(formatDuration(5_000)).toBe("00:05");
    expect(formatDuration(59 * 60_000 + 59_999)).toBe("59:59");
  });

  it("adds hours past one", () => {
    expect(formatDuration(3_723_000)).toBe("1:02:03");
    expect(formatDuration(25 * 3_600_000)).toBe("25:00:00");
  });

  it("never goes below zero", () => {
    expect(formatDuration(-1_000)).toBe("00:00");
  });

  it("reads back what it writes", () => {
    expect(parseDurationText(formatDuration(3_723_000))).toBe(3723);
  });
});
