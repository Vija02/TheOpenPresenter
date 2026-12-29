import type { media } from "@repo/backend-shared";
import ffmpegPath from "ffmpeg-static";
import { spawn } from "node:child_process";
import fs, { createWriteStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { lowPriority } from "../lowPriority";

/** What voice detectors and speech models work with */
export const SAMPLE_RATE = 16_000;
const BYTES_PER_SAMPLE = 2;

/** Mono 16-bit samples of an audio file, as they're decoded */
export async function* decodeSpeech(file: string) {
  const ffmpeg = spawn(
    ffmpegPath!,
    ["-nostdin", "-nostats", "-loglevel", "error", "-i", file]
      .concat(["-map", "0:a:0", "-ac", "1", "-ar", String(SAMPLE_RATE)])
      .concat(["-f", "s16le", "pipe:1"]),
    { stdio: ["ignore", "pipe", "pipe"], timeout: 30 * 60_000 },
  );
  lowPriority(ffmpeg);
  let stderr = "";
  ffmpeg.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
  const exited = new Promise<Error | null>((resolve) => {
    ffmpeg.on("error", resolve);
    ffmpeg.on("close", (code, signal) =>
      resolve(
        code === 0
          ? null
          : new Error(`ffmpeg decode failed (${signal ?? code}): ${stderr}`),
      ),
    );
  });
  try {
    let carry: Buffer = Buffer.alloc(0);
    for await (const chunk of ffmpeg.stdout as AsyncIterable<Buffer>) {
      const all = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const usable = all.length - (all.length % BYTES_PER_SAMPLE);
      carry = all.subarray(usable);
      if (usable) yield all.subarray(0, usable);
    }
    const failure = await exited;
    if (failure) throw failure;
  } finally {
    ffmpeg.kill("SIGKILL");
  }
}

export const toWav = (pcm: Buffer): Uint8Array<ArrayBuffer> => {
  const bytes = new ArrayBuffer(44 + pcm.length);
  const wav = Buffer.from(bytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * BYTES_PER_SAMPLE, 28);
  wav.writeUInt16LE(BYTES_PER_SAMPLE, 32);
  wav.writeUInt16LE(8 * BYTES_PER_SAMPLE, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return new Uint8Array(bytes);
};

type MediaHandler = InstanceType<typeof media.file.mediaHandler>;

/** Gives `use` a local copy, removed afterwards */
export const withLocalCopy = async <T>(
  store: Pick<MediaHandler, "getReadable">,
  mediaName: string,
  use: (file: string) => Promise<T>,
): Promise<T> => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "transcription-"));
  try {
    const file = path.join(dir, path.basename(mediaName));
    await pipeline(
      (await store.getReadable(mediaName)) as Readable,
      createWriteStream(file),
    );
    return await use(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};
