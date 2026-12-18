import { describe, expect, it } from "vitest";

import {
  canPair,
  channelsFor,
  meterPosition,
  pair,
  recordedCount,
  unpair,
} from "../AudioChannels/channels";

const one = (n: number, label = "", record = true) => ({
  channels: [n],
  label,
  record,
});

describe("audio channels", () => {
  it("starts with every channel on its own, recorded", () => {
    expect(channelsFor(2)).toEqual([one(1), one(2)]);
  });

  it("keeps a setup when the device has more or fewer channels now", () => {
    const saved = [
      one(1, "Vocals", false),
      { channels: [3, 4], label: "Keys", record: true },
    ];
    expect(channelsFor(5, saved)).toEqual([saved[0], one(2), saved[1], one(5)]);
    expect(channelsFor(3, saved)).toEqual([saved[0], one(2), one(3)]);
  });

  it("pairs an odd channel with the next", () => {
    const all = channelsFor(5);
    expect(all.map((_, i) => canPair(all, i))).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
    const paired = pair(all, 0);
    expect(paired[0]!.channels).toEqual([1, 2]);
    expect(canPair(paired, 0)).toBe(false);
    expect(recordedCount(paired)).toBe(5);
  });

  it("gets its names back after splitting and pairing again", () => {
    const main = [{ channels: [17, 18], label: "Main", record: true }];
    const split = unpair(main, 0);
    expect(split).toEqual([one(17, "Main L"), one(18, "Main R")]);
    expect(pair(split, 0)).toEqual(main);
    expect(unpair([{ ...main[0]!, label: "" }], 0)).toEqual([one(17), one(18)]);
  });

  it("shows levels in decibels", () => {
    expect(meterPosition(0)).toBe(0);
    expect(meterPosition(1)).toBe(1);
    expect(meterPosition(0.0316)).toBeCloseTo(0.5, 2);
  });
});
