import { SAMPLE_RATE } from "./audio";
import type { TrackAudio } from "./trackAudio";
import { FRAME } from "./voiceDetector";

const FRAME_MS = (FRAME / SAMPLE_RATE) * 1000;
const frames = (seconds: number) => Math.round((seconds * 1000) / FRAME_MS);

/** Less voice than this is noise. Even less for a short recording. */
const MIN_VOICE = frames(30);
const MIN_VOICE_SHARE = 0.005;
/** This much louder on another mic: this one only overhears it */
const OVERHEARD_DB = 15;
/** A room mic mostly overhears, and is hardly louder when it doesn't */
const ROOM_MIC_SHARE = 0.5;
const OWN_MIC_DB = 15;
/** How far below the clearest mic still counts as speaking into this one */
const OWN_VOICE_DB = 10;
const MIN_PART = frames(0.25);
const PADDING = frames(0.5);
/** Longer parts are cut at a quiet moment */
const MAX_PART = frames(120);

export type VoiceResult = "voice" | "silent" | "no_voice" | "room_mic";
export type Part = { startMs: number; endMs: number };
export type TrackVoices = { result: VoiceResult; parts: Part[] };

const runsOf = (on: Uint8Array, from = 0, to = on.length) => {
  const runs: [number, number][] = [];
  let start = -1;
  for (let i = from; i <= to; i++) {
    if (i < to && on[i]) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      runs.push([start, i]);
      start = -1;
    }
  }
  return runs;
};

/** Fills gaps of up to `gap` frames */
const joinRuns = (runs: [number, number][], gap: number) => {
  const joined: [number, number][] = [];
  for (const [start, end] of runs) {
    const last = joined[joined.length - 1];
    if (last && start - last[1] <= gap) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
};

const fill = (runs: [number, number][], length: number) => {
  const on = new Uint8Array(length);
  for (const [start, end] of runs) on.fill(1, start, end);
  return on;
};

/** Average over 9 frames, about 0.3 s */
const smooth = (level: Float32Array, length: number) => {
  const power = new Float64Array(length);
  for (let i = 0; i < level.length; i++) power[i] = 10 ** (level[i]! / 10);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let j = Math.max(0, i - 4); j <= Math.min(length - 1, i + 4); j++) {
      sum += power[j]!;
    }
    out[i] = 10 * Math.log10(sum / 9 + 1e-12);
  }
  return out;
};

const quantile = (values: number[], q: number) => {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.floor(sorted.length * q)] ?? -Infinity;
};

const cutLong = (
  [start, end]: [number, number],
  level: Float32Array,
): [number, number][] => {
  const parts: [number, number][] = [];
  while (end - start > MAX_PART) {
    // Leaves neither side too short
    const from = start + MAX_PART / 2;
    const to = Math.min(start + MAX_PART, end - MAX_PART / 4);
    let cut = from;
    for (let i = from; i < to; i++) if (level[i]! < level[cut]!) cut = i;
    parts.push([start, cut]);
    start = cut;
  }
  parts.push([start, end]);
  return parts;
};

/**
 * Who speaks into which mic, for tracks that start together. Mics hear each
 * other, so each is compared against its own usual loudness. Two people talking
 * at once are both kept.
 */
export const compareMics = (tracks: TrackAudio[]): TrackVoices[] => {
  const length = Math.max(0, ...tracks.map((t) => t.voice.length));
  const minVoice = Math.min(MIN_VOICE, length * MIN_VOICE_SHARE);

  const mics = tracks.map((track, index) => {
    const voice = fill(joinRuns(runsOf(track.voice), 10), length);
    return {
      index,
      voice,
      total: voice.reduce((sum, v) => sum + v, 0),
      level: smooth(track.level, length),
    };
  });
  const withVoice = mics.filter((m) => m.total > 0 && m.total >= minVoice);

  /** Loudness when it's the loudest mic, and when it only overhears another */
  const compare = (mic: (typeof mics)[number]) => {
    const leading: number[] = [];
    const overheard: number[] = [];
    const usual: number[] = [];
    for (let i = 0; i < length; i++) {
      if (!mic.voice[i]) continue;
      let loudest = -Infinity;
      for (const other of withVoice) {
        if (other !== mic && other.voice[i]) {
          loudest = Math.max(loudest, other.level[i]!);
        }
      }
      const level = mic.level[i]!;
      if (loudest - level >= OVERHEARD_DB) overheard.push(level);
      else usual.push(level);
      if (level >= loudest) leading.push(level);
    }
    const isRoomMic =
      overheard.length > mic.total * ROOM_MIC_SHARE &&
      // Not someone who says little, on a mic that hears everyone else
      (leading.length < minVoice ||
        quantile(leading, 0.5) - quantile(overheard, 0.5) < OWN_MIC_DB);
    return { mic, isRoomMic, usual: quantile(usual, 0.75) };
  };
  const compared = withVoice.map(compare);
  const room = new Set(
    compared.filter((c) => c.isRoomMic).map((c) => c.mic.index),
  );
  const own = compared.filter((c) => !c.isRoomMic);
  const kept = own.map((c) => c.mic);
  const usual = own.map((c) => c.usual);

  const clearest = new Float32Array(length).fill(-Infinity);
  kept.forEach((mic, k) => {
    for (let i = 0; i < length; i++) {
      clearest[i] = Math.max(clearest[i]!, mic.level[i]! - usual[k]!);
    }
  });

  const parts = new Map<number, Part[]>();
  kept.forEach((mic, k) => {
    const own = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      own[i] =
        mic.voice[i] && mic.level[i]! - usual[k]! >= clearest[i]! - OWN_VOICE_DB
          ? 1
          : 0;
    }
    const spoken = runsOf(mic.voice)
      .flatMap(([start, end]) => joinRuns(runsOf(own, start, end), 15))
      .filter(([start, end]) => end - start >= MIN_PART)
      .map(([start, end]): [number, number] => [
        Math.max(0, start - PADDING),
        Math.min(length, end + PADDING),
      ]);
    parts.set(
      mic.index,
      joinRuns(spoken, PADDING)
        .flatMap((run) => cutLong(run, mic.level))
        .map(([start, end]) => ({
          startMs: Math.round(start * FRAME_MS),
          endMs: Math.round(end * FRAME_MS),
        })),
    );
  });

  return mics.map((mic) => ({
    result: parts.get(mic.index)?.length
      ? "voice"
      : room.has(mic.index)
        ? "room_mic"
        : tracks[mic.index]!.level.some((db) => db > -60)
          ? "no_voice"
          : "silent",
    parts: parts.get(mic.index) ?? [],
  }));
};
