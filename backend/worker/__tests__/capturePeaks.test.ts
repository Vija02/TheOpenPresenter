import { describe, expect, it } from "vitest";

import { loudestDb, peaksOf } from "../src/capture/peaks";

const samples = (...values: number[]) => {
  const buf = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => buf.writeInt16LE(v, i * 2));
  return buf;
};

describe("peaksOf", () => {
  it("keeps the loudest sample of each 1/50 s, across channels", async () => {
    // 2 channels at 100 Hz: 2 frames per point
    const pcm = samples(0, 100, -32768, 0, 0, 0, 0, 33, 16384, 0);
    // Split mid-sample, as pipes do
    const chunks = [pcm.subarray(0, 3), pcm.subarray(3)];
    const peaks = await peaksOf(chunks, 2, 100);
    // 0 dBFS, silence, then the last part: -6 dBFS
    expect([...peaks]).toEqual([255, 0, 229]);
    expect(loudestDb(peaks)).toBe(0);
    expect(loudestDb(peaks.subarray(1))).toBeCloseTo(-6, 0);
    expect(loudestDb(peaks.subarray(1, 2))).toBe(-60);
  });
});
