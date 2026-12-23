import {
  AudioBufferSink,
  FLAC,
  Input,
  MP4,
  UrlSource,
  WEBM,
  canDecodeAudio,
} from "mediabunny";

/** How far ahead each channel is decoded and scheduled */
const WINDOW_S = 6;
/** The longest piece scheduled at once */
const PIECE_S = 1;
/** Time to decode a buffer and hand it to the audio thread */
const DECODE_S = 0.05;
/** Waits before trying a channel that failed again; the last repeats */
const RETRY_MS = [2000, 5000, 15_000, 30_000];
/** WebM rounds timestamps to the millisecond */
const ROUNDING_S = 0.0011;

export type Channel = {
  id: string;
  url: string;
  start: number;
  end: number;
  rate: number;
};

type OpenFile = {
  input: Input;
  sink: AudioBufferSink;
  /** Exact file time of a buffer stamped `timestamp` */
  timeOf: (timestamp: number) => number;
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

const open = async (url: string): Promise<OpenFile> => {
  const input = new Input({
    source: new UrlSource(url),
    formats: [FLAC, WEBM, MP4],
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) {
      throw new Error(`Can't decode ${url}`);
    }
    const sink = new AudioBufferSink(track);
    const [first, second] = await firstTwo(sink.buffers(0));
    const timeOf =
      first && second
        ? frameGrid(
            first.timestamp,
            first.buffer.duration,
            second.buffer.duration,
          )
        : (t: number) => t;
    return { input, sink, timeOf };
  } catch (error) {
    input.dispose();
    throw error;
  }
};

const firstTwo = async <T>(items: AsyncGenerator<T>) => {
  const found: T[] = [];
  for await (const item of items) {
    if (found.push(item) === 2) break;
  }
  return found;
};

/** Puts timestamps rounded by the container back on the codec's frame grid */
export const frameGrid = (
  firstTimestamp: number,
  firstDuration: number,
  frame: number,
) => {
  const shift = Math.abs(firstTimestamp) < ROUNDING_S ? -firstTimestamp : 0;
  const phase = firstTimestamp + shift + firstDuration;
  return (timestamp: number) => {
    const t = timestamp + shift;
    const snapped = phase + Math.round((t - phase) / frame) * frame;
    return Math.abs(snapped - t) < ROUNDING_S ? snapped : t;
  };
};

type Piece = { buffer: AudioBuffer; timestamp: number };

/**
 * Joins decoded buffers: thousands of 20 ms ones are slow to play on phones.
 * The first goes out alone, so playing starts at once; then each piece doubles.
 */
export async function* joined(
  items: AsyncIterable<Piece>,
  context: BaseAudioContext,
): AsyncGenerator<Piece> {
  let held: Piece[] = [];
  let seconds = 0;
  let wanted = 0;
  const join = (): Piece => {
    const { buffer: first, timestamp } = held[0]!;
    if (held.length === 1) return held[0]!;
    const buffer = context.createBuffer(
      first.numberOfChannels,
      held.reduce((sum, { buffer }) => sum + buffer.length, 0),
      first.sampleRate,
    );
    let at = 0;
    for (const { buffer: part } of held) {
      for (let c = 0; c < first.numberOfChannels; c++) {
        buffer.copyToChannel(part.getChannelData(c), c, at);
      }
      at += part.length;
    }
    return { buffer, timestamp };
  };
  for await (const item of items) {
    held.push(item);
    seconds += item.buffer.duration;
    if (seconds < wanted) continue;
    yield join();
    wanted = Math.min(PIECE_S, seconds * 2);
    held = [];
    seconds = 0;
  }
  if (held.length > 0) yield join();
}

const keyOf = (channel: Channel) => `${channel.id}|${channel.url}`;

export class Multitrack<C extends BaseAudioContext = BaseAudioContext> {
  readonly output: GainNode;
  private channels = new Map<string, Channel>();
  private gains = new Map<string, GainNode>();
  private sources = new Map<string, Set<AudioBufferSourceNode>>();
  private files = new Map<string, Promise<OpenFile>>();
  private levels = new Map<string, number>();
  private failures = new Map<string, number>();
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
      this.file(channel.url).catch(() => {});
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
    for (const sources of this.sources.values()) {
      for (const source of sources) source.stop();
      sources.clear();
    }
  }

  dispose() {
    this.stop();
    this.setChannels([]);
    this.output.disconnect();
  }

  private file(url: string) {
    let file = this.files.get(url);
    if (!file) {
      file = open(url);
      this.files.set(url, file);
      // A failed open can be tried again later
      file.catch(() => {
        if (this.files.get(url) === file) this.files.delete(url);
      });
    }
    return file;
  }

  private remove(key: string) {
    if (this.failures.delete(key)) {
      this.onStatus(this.channels.get(key)!.id, null);
    }
    for (const source of this.sources.get(key) ?? []) source.stop();
    this.sources.delete(key);
    this.channels.delete(key);
  }

  private closeUnused() {
    const used = new Set([...this.channels.values()].map((c) => c.url));
    for (const [url, file] of this.files) {
      if (used.has(url)) continue;
      this.files.delete(url);
      file.then((f) => f.input.dispose()).catch(() => {});
    }
  }

  /** `after`: the context time this channel is already scheduled until */
  private async schedule(key: string, channel: Channel, run: Run, after = 0) {
    const current = () =>
      this.token === run.token && this.channels.get(key) === channel;
    const sources = this.sources.get(key)!;
    const gain = this.gains.get(channel.id)!;
    let end = after;
    try {
      const file = await this.file(channel.url);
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
      if (from >= until) return;

      // Counted on from the first buffer, so rounding never adds up
      let fileTime: number | null = null;
      for await (const { buffer, timestamp } of joined(
        file.sink.buffers(from - ROUNDING_S, until),
        this.context,
      )) {
        if (!current()) return;
        fileTime ??= file.timeOf(timestamp);
        const when = base + fileTime / rate;
        fileTime += buffer.duration;
        // Decoding fell behind: skip what's late rather than play it out of step
        const floor = Math.max(startAt, this.context.currentTime + DECODE_S);
        const offset = Math.max(0, (floor - when) * rate);
        if (offset >= buffer.duration) continue;
        const source = this.context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        source.connect(gain);
        source.onended = () => sources.delete(source);
        sources.add(source);
        source.start(Math.max(when, floor), offset);
        end = Math.max(when, floor) + (buffer.duration - offset) / rate;
        if (this.failures.delete(key)) this.onStatus(channel.id, null);
        while ((when - this.context.currentTime) * run.speed > this.windowS) {
          await new Promise((r) => setTimeout(r, 250));
          if (!current()) return;
        }
      }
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
