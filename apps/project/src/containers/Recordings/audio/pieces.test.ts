import { describe, expect, it } from "vitest";

import { type Piece, durationOf, frameGrid, joined } from "./pieces";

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
  it("starts with one, grows to a second, and keeps every sample", async () => {
    const RATE = 48000;
    const FRAMES = 960;
    async function* packets(): AsyncGenerator<Piece> {
      for (let i = 0; i < 200; i++) {
        const left = Float32Array.from(
          { length: FRAMES },
          (_, s) => i * FRAMES + s + 1,
        );
        const channels = [left, left.map((sample) => -sample)];
        yield { channels, sampleRate: RATE, timestamp: i * 0.02 };
      }
    }
    const pieces: Piece[] = [];
    for await (const piece of joined(packets())) pieces.push(piece);

    expect(pieces[0]!.channels[0]!.length).toBe(FRAMES);
    expect(pieces.length).toBeLessThan(12);
    let at = 0;
    for (const piece of pieces) {
      expect(durationOf(piece)).toBeLessThan(1.03);
      expect(piece.timestamp).toBeCloseTo(at / RATE, 6);
      const [left, right] = piece.channels;
      for (let s = 0; s < left!.length; s++) {
        at++;
        if (left![s] !== at || right![s] !== -at) {
          throw new Error(`Sample ${at} is wrong`);
        }
      }
    }
    expect(at).toBe(200 * FRAMES);
  });
});
