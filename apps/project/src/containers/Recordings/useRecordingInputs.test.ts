import { describe, expect, it, vi } from "vitest";

import { toInputs } from "./useRecordingInputs";

vi.mock("@repo/lib", () => ({
  mediaDataPath: (name: string) => `/media/data/${name}`,
}));

let next = 0;
const track = ({
  source = "xr18",
  kind = "audio",
  channels = [1],
  label = null as string | null,
  startedAt = "2026-12-20T10:00:00.000Z",
  endedAt = "2026-12-20T10:10:00.000Z" as string | null,
  frameCount = null as number | null,
  versions = [{ complete: true, peaks: true }] as {
    complete: boolean;
    peaks?: boolean;
    opus?: boolean;
    createdAt?: string;
  }[],
} = {}) => {
  const id = `t${++next}`;
  return {
    id,
    sourceId: source,
    startedAt,
    endedAt,
    durationMs: null,
    pieceCount: 1,
    channels,
    label,
    groupId: null,
    sampleRate: 48000,
    frameCount,
    source: { id: source, label: source.toUpperCase(), kind },
    captureTrackVersionsByTrackId: {
      nodes: versions.map((v, i) => ({
        id: `${id}v${i}`,
        isComplete: v.complete,
        createdAt: v.createdAt ?? new Date().toISOString(),
        media: { id: "m", mediaName: `${id}-${i}.flac` },
        peaksMedia: v.peaks ? { id: "p", mediaName: `${id}-${i}.bin` } : null,
        opusMedia: v.opus ? { id: "o", mediaName: `${id}-${i}.webm` } : null,
      })),
    },
  };
};

const inputs = (
  tracks: ReturnType<typeof track>[],
  opus = false,
  kept?: Map<string, string>,
) =>
  toInputs(tracks as unknown as Parameters<typeof toInputs>[0], {
    opus,
    kept,
  });

describe("toInputs", () => {
  it("groups audio by device, then channel or pair, in channel order", () => {
    const { cameras, audio } = inputs([
      track({ channels: [17, 18], label: "Main" }),
      track({ channels: [10] }),
      track({ channels: [2], label: "Keys" }),
      track({ source: "cam", kind: "camera", channels: [] }),
    ]);
    expect(cameras.map((c) => c.label)).toEqual(["CAM"]);
    expect(audio).toHaveLength(1);
    expect(audio[0]!.tracks.map((t) => t.label)).toEqual([
      "Keys",
      "Channel 10",
      "Main",
    ]);
  });

  it("puts a channel's later tracks into one, as parts", () => {
    const { audio } = inputs([
      track({ endedAt: null }),
      track({
        startedAt: "2026-12-20T10:05:00.000Z",
        endedAt: "2026-12-20T10:20:00.000Z",
      }),
    ]);
    const [first, second] = audio[0]!.tracks[0]!.parts;
    // One that never said when it ended stops where the next starts
    expect(first!.end).toBe(second!.start);
  });

  it("follows a clock that runs slightly fast, but not a bad end time", () => {
    // 600 s on the wall, 600.6 s of samples: 0.1% fast
    const fast = inputs([track({ frameCount: 600.6 * 48000 })]);
    expect(fast.audio[0]!.tracks[0]!.parts[0]!.rate).toBeCloseTo(1.001);
    const wrong = inputs([track({ frameCount: 900 * 48000 })]);
    expect(wrong.audio[0]!.tracks[0]!.parts[0]!.rate).toBe(1);
  });

  it("waits for a full file, playing the partial one meanwhile", () => {
    const { audio } = inputs([track({ versions: [{ complete: false }] })]);
    const channel = audio[0]!.tracks[0]!;
    expect(channel.waiting).toBe(true);
    expect(channel.parts[0]!.url).toMatch(/\.flac$/);
  });

  it("expects a waveform for a new file only", () => {
    const old = new Date(Date.now() - 60 * 60_000).toISOString();
    const { audio } = inputs([
      track({ channels: [1], versions: [{ complete: true }] }),
      track({ channels: [2], versions: [{ complete: true, createdAt: old }] }),
      track({ channels: [3] }),
    ]);
    expect(
      audio[0]!.tracks.map((t) => [
        t.parts[0]!.peaksSoon,
        !!t.parts[0]!.peaksUrl,
      ]),
    ).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it("plays the Opus copy where the browser can, else the FLAC", () => {
    const tracks = [
      track({ versions: [{ complete: true, opus: true }] }),
      track({ channels: [2] }),
    ];
    const urls = (opus: boolean) =>
      inputs(tracks, opus).audio[0]!.tracks.map((t) =>
        t.parts[0]!.url.split(".").pop(),
      );
    expect(urls(true)).toEqual(["webm", "flac"]);
    expect(urls(false)).toEqual(["flac", "flac"]);
  });

  it("keeps a channel's file once chosen, so playback isn't interrupted", () => {
    const kept = new Map<string, string>();
    const before = track();
    const after = {
      ...before,
      captureTrackVersionsByTrackId: {
        nodes: before.captureTrackVersionsByTrackId.nodes.map((v) => ({
          ...v,
          opusMedia: { id: "o", mediaName: "later.webm" },
        })),
      },
    };
    const url = (t: typeof before, k?: Map<string, string>) =>
      inputs([t], true, k).audio[0]!.tracks[0]!.parts[0]!.url;
    expect(url(before, kept)).toMatch(/\.flac$/);
    expect(url(after, kept)).toMatch(/\.flac$/);
    expect(url(after)).toBe("/media/data/later.webm");
  });
});
