import { describe, expect, it } from "vitest";

import { frameGrid, joined } from "./multitrack";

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

describe("joined", () => {
  const RATE = 48000;
  const fakeBuffer = (channels: number, length: number) => {
    const data = Array.from(
      { length: channels },
      () => new Float32Array(length),
    );
    return {
      numberOfChannels: channels,
      length,
      sampleRate: RATE,
      duration: length / RATE,
      getChannelData: (c: number) => data[c]!,
      copyToChannel: (from: Float32Array, c: number, at = 0) =>
        data[c]!.set(from, at),
    } as unknown as AudioBuffer;
  };
  const context = { createBuffer: fakeBuffer } as unknown as BaseAudioContext;

  it("starts with one buffer, grows to a second, and keeps every sample", async () => {
    let sample = 0;
    async function* packets() {
      for (let i = 0; i < 200; i++) {
        const buffer = fakeBuffer(2, 960);
        for (let s = 0; s < 960; s++) {
          buffer.getChannelData(0)[s] = sample;
          buffer.getChannelData(1)[s] = -sample;
          sample++;
        }
        yield { buffer, timestamp: i * 0.02 };
      }
    }
    const pieces = [];
    for await (const piece of joined(packets(), context)) pieces.push(piece);

    expect(pieces[0]!.buffer.length).toBe(960);
    expect(pieces.length).toBeLessThan(12);
    let at = 0;
    for (const { buffer, timestamp } of pieces) {
      expect(buffer.duration).toBeLessThan(1.03);
      expect(timestamp).toBeCloseTo(at / RATE, 6);
      const [left, right] = [
        buffer.getChannelData(0),
        buffer.getChannelData(1),
      ];
      for (let s = 0; s < buffer.length; s++, at++) {
        if (left[s] !== at || right[s] !== 0 - at) {
          throw new Error(`Sample ${at} is wrong`);
        }
      }
    }
    expect(at).toBe(200 * 960);
  });
});
