import { decodeSpeech } from "./audio";
import { QUIET_DB } from "./levels";
import { FRAME, createVoiceDetector } from "./voiceDetector";

/** Kept around anything loud, so quiet starts and ends of words are heard */
const KEEP_FRAMES = 62;

export type TrackAudio = {
  /** Per frame: 1 if someone is heard */
  voice: Uint8Array;
  /** Per frame, in dBFS */
  level: Float32Array;
};

/** Listens to a whole track. Quiet stretches are skipped, being most of it. */
export const readTrackAudio = async (file: string): Promise<TrackAudio> => {
  const detector = await createVoiceDetector();
  const voice: number[] = [];
  const level: number[] = [];

  // Quiet frames wait here, in case something loud follows
  let waiting: { index: number; samples: Int16Array }[] = [];
  let listenUntil = -1;
  let last = -1;
  const listen = async (index: number, samples: Int16Array) => {
    if (index !== last + 1) detector.reset();
    last = index;
    if (await detector.hasVoice(samples)) voice[index] = 1;
  };

  const add = async (samples: Int16Array) => {
    const index = level.length;
    let sum = 0;
    let peak = 0;
    for (const sample of samples) {
      sum += sample * sample;
      if (Math.abs(sample) > peak) peak = Math.abs(sample);
    }
    level.push(10 * Math.log10(sum / FRAME / 32768 ** 2 + 1e-12));
    voice.push(0);

    if (20 * Math.log10(Math.max(peak, 1) / 32768) > QUIET_DB) {
      for (const frame of waiting) await listen(frame.index, frame.samples);
      waiting = [];
      listenUntil = index + KEEP_FRAMES;
    }
    if (index <= listenUntil) {
      await listen(index, samples);
    } else {
      waiting.push({ index, samples });
      if (waiting.length > KEEP_FRAMES) waiting.shift();
    }
  };

  let frame = new Int16Array(FRAME);
  let filled = 0;
  for await (const chunk of decodeSpeech(file)) {
    for (let i = 0; i < chunk.length; i += 2) {
      frame[filled++] = chunk.readInt16LE(i);
      if (filled === FRAME) {
        await add(frame);
        frame = new Int16Array(FRAME);
        filled = 0;
      }
    }
  }
  return { voice: Uint8Array.from(voice), level: Float32Array.from(level) };
};
