import type {
  TranscribeOptions,
  TranscriptSegment,
} from "@repo/base-plugin/server";

import { SAMPLE_RATE, toWav } from "./audio";
import type { Part } from "./compareMics";

const PROFILE = "recordings.transcribe";

export type Line = Part & { text: string };
export type Block = Part & { parts: Part[] };

/** Closer parts are sent together: models do better with context */
const JOIN_MS = 5_000;
const MAX_BLOCK_MS = 5 * 60_000;
/** On their own, clips this short mostly come back as made-up words */
const MIN_BLOCK_MS = 2_000;

export const toBlocks = (parts: Part[]): Block[] => {
  const blocks: Block[] = [];
  for (const part of parts) {
    const last = blocks[blocks.length - 1];
    if (
      last &&
      part.startMs - last.endMs <= JOIN_MS &&
      part.endMs - last.startMs <= MAX_BLOCK_MS
    ) {
      last.parts.push(part);
      last.endMs = part.endMs;
    } else {
      blocks.push({ ...part, parts: [part] });
    }
  }
  return blocks;
};

export const isTooShort = (block: Block) =>
  block.endMs - block.startMs < MIN_BLOCK_MS;

const statusOf = (err: unknown) => (err as { status?: number })?.status ?? 0;

export const isRefused = (err: unknown) =>
  [400, 413, 415, 422].includes(statusOf(err));

export const isBlocked = (err: unknown) =>
  [401, 402, 403].includes(statusOf(err));

const byteAt = (ms: number) => Math.round((ms * SAMPLE_RATE) / 1000) * 2;

/** Cuts the blocks out of a track, silent wherever someone else is speaking */
export async function* readBlocks(
  pcm: AsyncIterable<Buffer>,
  blocks: Block[],
): AsyncGenerator<{ block: Block; audio: Buffer }, void, unknown> {
  let position = 0;
  let next = 0;
  let audio: Buffer | null = null;
  for await (const chunk of pcm) {
    const chunkEnd = position + chunk.length;
    while (next < blocks.length) {
      const block = blocks[next]!;
      const start = byteAt(block.startMs);
      if (start >= chunkEnd) break;
      audio ??= Buffer.alloc(byteAt(block.endMs) - start);
      for (const part of block.parts) {
        const from = Math.max(byteAt(part.startMs), position);
        const to = Math.min(byteAt(part.endMs), chunkEnd);
        if (from < to) {
          chunk.copy(audio, from - start, from - position, to - position);
        }
      }
      if (byteAt(block.endMs) > chunkEnd) break;
      yield { block, audio };
      audio = null;
      next++;
    }
    position = chunkEnd;
    if (next >= blocks.length) return;
  }
  // The end of the last one may be cut off by a fraction of a second
  if (audio) yield { block: blocks[next]!, audio };
}

/** In two, so only what's refused is left out */
export const splitBlock = (block: Block, audio: Buffer) => {
  if (block.parts.length < 2) return null;
  const middle = Math.ceil(block.parts.length / 2);
  return [block.parts.slice(0, middle), block.parts.slice(middle)].map(
    (parts) => {
      const { startMs } = parts[0]!;
      const { endMs } = parts[parts.length - 1]!;
      const offset = byteAt(block.startMs);
      return {
        block: { startMs, endMs, parts },
        audio: audio.subarray(byteAt(startMs) - offset, byteAt(endMs) - offset),
      };
    },
  );
};

/** Eg. "*sobs*", "[Music]" or "♪": sounds it describes, not words */
const withoutSounds = (text: string) =>
  text
    .replace(/\*[^*]*\*|\[[^\]]*\]|♪/g, " ")
    .replace(/\0/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Stuck repeating itself. A chorus sung over and over stays below this. */
const STUCK = 10;

const isMadeUp = (segment: TranscriptSegment) =>
  ((segment.noSpeechProb ?? 0) > 0.6 && (segment.avgLogprob ?? 0) < -1) ||
  (segment.compressionRatio ?? 0) > STUCK;

export const toLines = (block: Block, segments: TranscriptSegment[]): Line[] =>
  segments.flatMap((segment) => {
    const text = withoutSounds(segment.text);
    if (!/[\p{L}\p{N}]/u.test(text) || isMadeUp(segment)) return [];
    const at = (seconds: number) =>
      Math.min(block.endMs, block.startMs + Math.round(seconds * 1000));
    return [
      {
        startMs: at(segment.start),
        endMs: Math.max(at(segment.start), at(segment.end)),
        text,
      },
    ];
  });

type Transcribe = (
  wav: Uint8Array<ArrayBuffer>,
  options: TranscribeOptions,
) => Promise<TranscriptSegment[]>;

export const transcribeBlock = async (
  transcribe: Transcribe,
  block: Block,
  audio: Buffer,
): Promise<Line[]> =>
  toLines(
    block,
    await transcribe(toWav(audio), {
      provider: PROFILE,
      timeoutMs: 90_000,
      maxRetries: 2,
    }),
  );
