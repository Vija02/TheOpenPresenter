/// <reference lib="webworker" />
import {
  AudioSample,
  AudioSampleSink,
  CustomSource,
  FLAC,
  Input,
  MP4,
  WEBM,
} from "mediabunny";

import type { DecoderInMessage, DecoderOutMessage } from "./decoderProtocol";
import { type Piece, frameGrid, joined } from "./pieces";
import { RangedFile } from "./rangedFile";

declare const self: DedicatedWorkerGlobalScope;

type OpenFile = {
  input: Input;
  sink: AudioSampleSink;
  /** Exact file time of a sample stamped `timestamp` */
  timeOf: (timestamp: number) => number;
};

const files = new Map<string, Promise<OpenFile>>();
const readers = new Map<number, AsyncGenerator<Piece>>();

const post = (message: DecoderOutMessage, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer);

const fail = (id: number, error: unknown) =>
  post({
    type: "failed",
    id,
    message: error instanceof Error ? error.message : String(error),
  });

const open = async (url: string): Promise<OpenFile> => {
  const file = new RangedFile(url);
  const input = new Input({
    source: new CustomSource({
      getSize: () => file.getSize(),
      read: (start, end) => file.read(start, end),
      dispose: () => file.close(),
      maxCacheSize: 2 ** 20,
      // One that fails is asked for again when it's needed
      handleUnhandledError: () => {},
    }),
    formats: [FLAC, WEBM, MP4],
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) {
      throw new Error(`Can't decode ${url}`);
    }
    const sink = new AudioSampleSink(track);
    const starts: { timestamp: number; duration: number }[] = [];
    for await (const sample of sink.samples(0)) {
      starts.push({ timestamp: sample.timestamp, duration: sample.duration });
      sample.close();
      if (starts.length === 2) break;
    }
    const [first, second] = starts;
    const timeOf =
      first && second
        ? frameGrid(first.timestamp, first.duration, second.duration)
        : (t: number) => t;
    return { input, sink, timeOf };
  } catch (error) {
    input.dispose();
    throw error;
  }
};

const fileOf = (url: string) => {
  let file = files.get(url);
  if (!file) {
    file = open(url);
    files.set(url, file);
    // A failed open can be tried again later
    file.catch(() => {
      if (files.get(url) === file) files.delete(url);
    });
  }
  return file;
};

const toPiece = (sample: AudioSample, timestamp: number): Piece => {
  try {
    const channels = Array.from(
      { length: sample.numberOfChannels },
      (_, planeIndex) => {
        const data = new Float32Array(sample.numberOfFrames);
        sample.copyTo(data, { planeIndex, format: "f32-planar" });
        return data;
      },
    );
    return { channels, sampleRate: sample.sampleRate, timestamp };
  } finally {
    sample.close();
  }
};

async function* read(url: string, from: number, until: number) {
  const { sink, timeOf } = await fileOf(url);
  for await (const sample of sink.samples(from, until)) {
    yield toPiece(sample, timeOf(sample.timestamp));
  }
}

const next = async (id: number) => {
  try {
    const result = await readers.get(id)?.next();
    const piece = result?.value ?? null;
    post(
      { type: "piece", id, piece },
      piece?.channels.map((data: Float32Array<ArrayBuffer>) => data.buffer),
    );
  } catch (error) {
    fail(id, error);
  }
};

const openFor = async (id: number, url: string) => {
  try {
    await fileOf(url);
    post({ type: "opened", id });
  } catch (error) {
    fail(id, error);
  }
};

self.onmessage = ({ data }: MessageEvent<DecoderInMessage>) => {
  switch (data.type) {
    case "open":
      void openFor(data.id, data.url);
      break;
    case "close": {
      const file = files.get(data.url);
      files.delete(data.url);
      file?.then((f) => f.input.dispose()).catch(() => {});
      break;
    }
    case "read":
      readers.set(data.id, joined(read(data.url, data.from, data.until)));
      break;
    case "next":
      void next(data.id);
      break;
    case "stop":
      readers
        .get(data.id)
        ?.return(undefined)
        .catch(() => {});
      readers.delete(data.id);
      break;
  }
};
