import { describe, expect, it } from "vitest";

import { type SavedMix, defaultMix, readMix } from "./mix";

const saved = (id: string, madeDefaultAt: string | null): SavedMix => ({
  id,
  name: id,
  mix: readMix({}),
  madeDefaultAt,
  createdAt: "2026-12-20T10:00:00Z",
  createdBy: null,
});

describe("readMix", () => {
  it("keeps the channels it understands", () => {
    expect(
      readMix({
        version: 1,
        audio: {
          channels: {
            "s:1": { on: true, volume: 0.5 },
            "s:2": { on: "yes" },
            "s:3": { on: false, volume: 3 },
          },
        },
      }),
    ).toEqual({
      version: 1,
      audio: {
        channels: {
          "s:1": { on: true, volume: 0.5 },
          "s:3": { on: false, volume: 1 },
        },
      },
    });
  });

  it("makes do with anything", () => {
    expect(readMix(null)).toEqual({ version: 1, audio: { channels: {} } });
    expect(readMix({ version: 2, camera: {} }).audio.channels).toEqual({});
  });
});

describe("defaultMix", () => {
  it("is the one made default last", () => {
    expect(
      defaultMix([
        saved("a", "2026-12-20T10:00:00Z"),
        saved("b", "2026-12-21T10:00:00Z"),
        saved("c", null),
      ])?.id,
    ).toBe("b");
  });

  it("is none until one is made default", () => {
    expect(defaultMix([saved("a", null)])).toBeNull();
  });
});
