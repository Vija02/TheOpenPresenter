import path from "node:path";
import { describe, expect, it } from "vitest";

import { SAMPLE_RATE } from "../src/transcription/audio";
import { compareMics } from "../src/transcription/compareMics";
import { readTrackAudio } from "../src/transcription/trackAudio";

const FPS = SAMPLE_RATE / 512;

/** Seconds of [start, end, dB], silent elsewhere */
const track = (length: number, ...spoken: [number, number, number][]) => {
  const voice = new Uint8Array(length * FPS);
  const level = new Float32Array(length * FPS).fill(-120);
  for (const [start, end, db] of spoken) {
    voice.fill(1, start * FPS, end * FPS);
    level.fill(db, start * FPS, end * FPS);
  }
  return { voice, level };
};

/** Without the half second kept around each part */
const seconds = (parts: { startMs: number; endMs: number }[]) =>
  parts.map((p) => [
    Math.round((p.startMs + 500) / 1000),
    Math.round((p.endMs - 500) / 1000),
  ]);

describe("compareMics", () => {
  it("leaves out silence, noise and room mics", () => {
    const noise = track(600);
    noise.level.fill(-40);
    const found = compareMics([
      track(600, [100, 200, -20]),
      track(600, [100, 200, -45]),
      noise,
      track(600),
    ]);
    expect(found.map((f) => f.result)).toEqual([
      "voice",
      "room_mic",
      "no_voice",
      "silent",
    ]);
    expect(seconds(found[0]!.parts)).toEqual([[100, 200]]);
    expect(found[1]!.parts).toEqual([]);
  });

  it("keeps both sides of a conversation, without what leaks between mics", () => {
    const [a, b] = compareMics([
      track(600, [10, 60, -20], [60, 62, -40], [70, 100, -20]),
      // Quieter mic: judged by its own usual level
      track(600, [10, 60, -55], [60, 62, -32], [200, 230, -30]),
    ]);
    expect(seconds(a!.parts)).toEqual(
      [
        [10, 60],
        [70, 100],
      ].map(([s, e]) => [s! - 0, e! + 0]),
    );
    expect(seconds(b!.parts)).toEqual([
      [60, 62],
      [200, 230],
    ]);
  });

  it("keeps someone who says little on a mic that overhears a lot", () => {
    const [, guest] = compareMics([
      track(1200, [0, 1000, -20]),
      track(1200, [0, 1000, -55], [1010, 1100, -30]),
    ]);
    expect(guest!.result).toBe("voice");
    expect(seconds(guest!.parts)).toEqual([[1010, 1100]]);
  });

  it("keeps two people talking at once", () => {
    const found = compareMics([
      track(600, [10, 60, -20]),
      track(600, [30, 80, -25]),
    ]);
    expect(seconds(found[0]!.parts)).toEqual([[10, 60]]);
    expect(seconds(found[1]!.parts)).toEqual([[30, 80]]);
  });

  it("keeps a room mic if it's the only one with voice", () => {
    expect(
      compareMics([track(600), track(600, [10, 90, -50])])[1]!.result,
    ).toBe("voice");
  });

  it("cuts long speech at its quietest moment", () => {
    const long = track(600, [0, 300, -20]);
    long.level.fill(-60, Math.round(90 * FPS), Math.round(91 * FPS));
    const [{ parts }] = compareMics([long]) as [
      ReturnType<typeof compareMics>[0],
    ];
    expect(Math.abs(parts[0]!.endMs - 90_500)).toBeLessThan(700);
    for (const [i, part] of parts.entries()) {
      expect(part.endMs - part.startMs).toBeLessThanOrEqual(120_000);
      if (i) expect(part.startMs).toBe(parts[i - 1]!.endMs);
    }
  });

  it("calls it voice only if some is kept", () => {
    // Too short to be a word
    const [blip] = compareMics([track(10, [5, 5.2, -20])]);
    expect(blip).toEqual({ result: "no_voice", parts: [] });
  });

  it("copes with nothing to look at", () => {
    expect(compareMics([])).toEqual([]);
    expect(compareMics([track(0)])[0]!.result).toBe("silent");
  });
});

describe("readTrackAudio", () => {
  it("hears a voice in a real recording", async () => {
    const audio = await readTrackAudio(
      path.join(__dirname, "fixtures/speech.webm"),
    );
    expect(audio.voice.length / FPS).toBeCloseTo(11, 0);
    expect(audio.voice.reduce((sum, v) => sum + v, 0) / FPS).toBeGreaterThan(6);
  });

  it("fails on a broken file", async () => {
    await expect(readTrackAudio(__filename)).rejects.toThrow("decode failed");
  });
});
