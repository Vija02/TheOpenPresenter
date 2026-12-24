import { canDecodeAudio } from "mediabunny";

import { Decoder } from "./decoder";
import { type Piece, ROUNDING_S, durationOf } from "./pieces";

/** How far ahead each channel is decoded and scheduled */
const WINDOW_S = 6;
/** Decoding eases off once this much is scheduled */
const SOON_S = 2;
const PAUSE_MS = 250;
/** Time to decode a buffer and hand it to the audio thread */
const DECODE_S = 0.05;
/** Waits before trying a channel that failed again; the last repeats */
const RETRY_MS = [2000, 5000, 15_000, 30_000];

export type Channel = {
  id: string;
  url: string;
  start: number;
  end: number;
  rate: number;
};

type Run = { position: number; at: number; speed: number; token: number };

let supported: Promise<boolean> | undefined;
export const canPlayMultitrack = () =>
  (supported ??=
    typeof AudioDecoder === "undefined"
      ? Promise.resolve(false)
      : Promise.all([canDecodeAudio("opus"), canDecodeAudio("flac")]).then(
          (all) => all.every(Boolean),
          () => false,
        ));

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

const keyOf = (channel: Channel) => `${channel.id}|${channel.url}`;

export class Multitrack<C extends BaseAudioContext = BaseAudioContext> {
  readonly output: GainNode;
  private channels = new Map<string, Channel>();
  private gains = new Map<string, GainNode>();
  private sources = new Map<string, Set<AudioBufferSourceNode>>();
  private decoder = new Decoder();
  private opened = new Set<string>();
  private levels = new Map<string, number>();
  private failures = new Map<string, number>();
  private scheduled = new Map<string, number>();
  private run: Run | null = null;
  private token = 0;

  constructor(
    readonly context: C,
    /** A channel failed to load, or (`null`) plays again */
    private onStatus: (id: string, error: unknown) => void = () => {},
    private windowS = WINDOW_S,
  ) {
    this.output = context.createGain();
    this.output.connect(context.destination);
  }

  get playing() {
    return this.run !== null;
  }

  get speed() {
    return this.run?.speed ?? null;
  }

  /** In ms of the recording */
  position() {
    const run = this.run;
    if (!run) return null;
    return (
      run.position + (this.context.currentTime - run.at) * 1000 * run.speed
    );
  }

  get waiting() {
    const position = this.position();
    if (position === null) return false;
    return [...this.channels].some(
      ([key, { id, start, end }]) =>
        start <= position &&
        position < end &&
        !this.failures.has(key) &&
        this.levels.get(id) !== 0 &&
        (this.scheduled.get(key) ?? 0) <= this.context.currentTime,
    );
  }

  setChannels(channels: Channel[]) {
    const wanted = new Map(channels.map((c) => [keyOf(c), c]));
    for (const key of this.channels.keys()) {
      if (!wanted.has(key)) this.remove(key);
    }
    for (const [key, channel] of wanted) {
      if (this.channels.has(key)) continue;
      this.channels.set(key, channel);
      this.sources.set(key, new Set());
      // Opened now, so pressing play doesn't wait on it
      if (!this.opened.has(channel.url)) {
        this.opened.add(channel.url);
        this.decoder.open(channel.url).catch(() => {});
      }
      if (!this.gains.has(channel.id)) {
        const gain = this.context.createGain();
        gain.connect(this.output);
        this.gains.set(channel.id, gain);
      }
      if (this.run) void this.schedule(key, channel, this.run);
    }
    for (const id of this.gains.keys()) {
      if (!channels.some((c) => c.id === id)) {
        this.gains.get(id)!.disconnect();
        this.gains.delete(id);
        this.levels.delete(id);
      }
    }
    this.closeUnused();
  }

  setGain(id: string, value: number) {
    const gain = this.gains.get(id);
    const last = this.levels.get(id);
    if (!gain || last === value) return;
    this.levels.set(id, value);
    if (last === undefined) gain.gain.value = value;
    else gain.gain.setTargetAtTime(value, this.context.currentTime, 0.02);
  }

  /** Plays from `position` (ms of the recording) at the context's time `at` */
  start(position: number, at: number, speed = 1) {
    this.stop();
    const run = { position, at, speed, token: this.token };
    this.run = run;
    for (const [key, channel] of this.channels) {
      void this.schedule(key, channel, run);
    }
  }

  stop() {
    this.token++;
    this.run = null;
    this.scheduled.clear();
    for (const sources of this.sources.values()) {
      for (const source of sources) source.stop();
      sources.clear();
    }
  }

  dispose() {
    this.stop();
    this.setChannels([]);
    this.decoder.dispose();
    this.output.disconnect();
  }

  private remove(key: string) {
    if (this.failures.delete(key)) {
      this.onStatus(this.channels.get(key)!.id, null);
    }
    for (const source of this.sources.get(key) ?? []) source.stop();
    this.sources.delete(key);
    this.scheduled.delete(key);
    this.channels.delete(key);
  }

  private closeUnused() {
    const used = new Set([...this.channels.values()].map((c) => c.url));
    for (const url of this.opened) {
      if (used.has(url)) continue;
      this.opened.delete(url);
      this.decoder.close(url);
    }
  }

  private toBuffer({ channels, sampleRate }: Piece) {
    const buffer = this.context.createBuffer(
      channels.length,
      channels[0]!.length,
      sampleRate,
    );
    channels.forEach((data, c) => buffer.copyToChannel(data, c));
    return buffer;
  }

  /** `after`: the context time this channel is already scheduled until */
  private async schedule(key: string, channel: Channel, run: Run, after = 0) {
    const current = () =>
      this.token === run.token && this.channels.get(key) === channel;
    const sources = this.sources.get(key)!;
    const gain = this.gains.get(channel.id)!;
    let end = after;
    try {
      await this.decoder.open(channel.url);
      if (!current()) return;
      const rate = channel.rate * run.speed;
      // The context time file time 0 belongs at
      const base = run.at + (channel.start - run.position) / 1000 / run.speed;
      const startAt = Math.max(
        run.at,
        this.context.currentTime + DECODE_S,
        base,
        after,
      );
      const from = (startAt - base) * rate;
      const until = ((channel.end - channel.start) / 1000) * channel.rate;
      if (from >= until) {
        this.scheduled.set(key, Infinity);
        return;
      }

      // Counted on from the first piece, so rounding never adds up
      let fileTime: number | null = null;
      for await (const piece of this.decoder.read(
        channel.url,
        from - ROUNDING_S,
        until,
      )) {
        if (!current()) return;
        const duration = durationOf(piece);
        fileTime ??= piece.timestamp;
        const when = base + fileTime / rate;
        fileTime += duration;
        // Decoding fell behind: skip what's late rather than play it out of step
        const floor = Math.max(startAt, this.context.currentTime + DECODE_S);
        const offset = Math.max(0, (floor - when) * rate);
        if (offset >= duration) continue;
        const source = this.context.createBufferSource();
        source.buffer = this.toBuffer(piece);
        source.playbackRate.value = rate;
        source.connect(gain);
        source.onended = () => sources.delete(source);
        sources.add(source);
        source.start(Math.max(when, floor), offset);
        end = Math.max(when, floor) + (duration - offset) / rate;
        this.scheduled.set(key, end);
        if (this.failures.delete(key)) this.onStatus(channel.id, null);
        const ahead = () => (when - this.context.currentTime) * run.speed;
        // Real time: a hidden tab can stretch the pause to a second
        if (when - this.context.currentTime > SOON_S)
          await pause(PAUSE_MS / run.speed);
        while (current() && ahead() > this.windowS) await pause(PAUSE_MS);
        if (!current()) return;
      }
      if (current()) this.scheduled.set(key, Infinity);
    } catch (error) {
      if (!current()) return;
      const count = this.failures.get(key) ?? 0;
      this.failures.set(key, count + 1);
      this.onStatus(channel.id, error);
      setTimeout(
        () => {
          if (this.run === run && this.channels.get(key) === channel) {
            void this.schedule(key, channel, run, end);
          }
        },
        RETRY_MS[Math.min(count, RETRY_MS.length - 1)],
      );
    }
  }
}
