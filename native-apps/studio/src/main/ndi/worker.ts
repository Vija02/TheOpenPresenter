import { parentPort } from "worker_threads";

import { type FromWorker, IDLE_FPS, type ToWorker } from "./messages";
import { unpremultiply } from "./pixels";

/**
 * Sends frames and audio over NDI, off the main thread. NDI wants a steady
 * stream while Electron only paints changes, so the last frame is repeated.
 */

const RECEIVERS_POLL_MS = 250;
/** About a quarter second, before audio is dropped rather than delayed */
const MAX_QUEUED_AUDIO = 12;
const BYTES_PER_SAMPLE = 4;

// grandiose's typings miss parts of what it takes and returns
type Sender = {
  video(frame: object): Promise<void>;
  audio(frame: object): Promise<void>;
  connections(): number;
  destroy(): unknown;
};
type Grandiose = {
  send(options: object): Promise<Sender>;
  FORMAT_TYPE_PROGRESSIVE: number;
  FOURCC_BGRA: number;
  FOURCC_BGRX: number;
  FOURCC_FLTp: number;
};

type Frame = {
  data: ArrayBuffer;
  width: number;
  height: number;
  straight: boolean;
};

const port = parentPort!;
const post = (message: FromWorker) => port.postMessage(message);

let grandiose: Promise<Grandiose> | null = null;
const loadGrandiose = () =>
  (grandiose ??= import("grandiose") as unknown as Promise<Grandiose>);

class Output {
  private sender: Sender | null = null;
  private frame: Frame | null = null;
  private receivers = 0;
  private timer: NodeJS.Timeout | null = null;
  private poll: NodeJS.Timeout | null = null;
  private due = 0;
  /** Sends in progress. The sender must outlive them. */
  private video: Promise<void> = Promise.resolve();
  private audio: Promise<void> = Promise.resolve();
  private queuedAudio = 0;
  private stopped = false;

  constructor(
    private readonly id: string,
    private readonly ndi: Grandiose,
    private options: { fps: number; transparent: boolean },
  ) {}

  async start(name: string): Promise<void> {
    this.sender = await this.ndi.send({
      name,
      clockVideo: false,
      clockAudio: false,
    });
    if (this.stopped) return;
    this.poll = setInterval(() => this.countReceivers(), RECEIVERS_POLL_MS);
    this.due = performance.now();
    this.loop();
  }

  setOptions(options: { fps: number; transparent: boolean }): void {
    this.options = options;
  }

  setFrame(frame: Omit<Frame, "straight">): void {
    this.frame = { ...frame, straight: false };
  }

  private countReceivers(): void {
    const count = this.sender!.connections();
    if (count === this.receivers) return;
    const wasIdle = this.receivers === 0;
    this.receivers = count;
    post({ type: "receivers", id: this.id, count });
    if (wasIdle) {
      if (this.timer) clearTimeout(this.timer);
      this.due = performance.now();
      this.loop();
    }
  }

  private loop(): void {
    if (this.stopped) return;
    this.video = this.video.then(() => this.sendFrame());
    void this.video.then(() => {
      if (this.stopped) return;
      const fps = this.receivers > 0 ? this.options.fps : IDLE_FPS;
      const now = performance.now();
      this.due = Math.max(this.due + 1000 / fps, now);
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.loop(), this.due - now);
    });
  }

  private async sendFrame(): Promise<void> {
    const { frame, sender, ndi } = this;
    if (!frame || !sender || this.stopped) return;
    const { fps, transparent } = this.options;
    if (transparent && !frame.straight) {
      unpremultiply(frame.data);
      frame.straight = true;
    }
    try {
      await sender.video({
        xres: frame.width,
        yres: frame.height,
        frameRateN: fps * 1000,
        frameRateD: 1000,
        pictureAspectRatio: frame.width / frame.height,
        frameFormatType: ndi.FORMAT_TYPE_PROGRESSIVE,
        lineStrideBytes: frame.width * 4,
        fourCC: transparent ? ndi.FOURCC_BGRA : ndi.FOURCC_BGRX,
        data: Buffer.from(frame.data),
      });
    } catch (err) {
      console.error("[ndi] could not send a frame:", err);
    }
  }

  sendAudio(data: ArrayBuffer, channels: number, sampleRate: number): void {
    if (this.receivers === 0 || this.queuedAudio >= MAX_QUEUED_AUDIO) return;
    this.queuedAudio++;
    this.audio = this.audio.then(async () => {
      this.queuedAudio--;
      if (!this.sender || this.stopped) return;
      const channelStrideBytes = data.byteLength / channels;
      try {
        await this.sender.audio({
          sampleRate,
          noChannels: channels,
          noSamples: channelStrideBytes / BYTES_PER_SAMPLE,
          channelStrideBytes,
          fourCC: this.ndi.FOURCC_FLTp,
          data: Buffer.from(data),
        });
      } catch (err) {
        console.error("[ndi] could not send audio:", err);
      }
    });
  }

  async destroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.poll) clearInterval(this.poll);
    await Promise.all([this.video, this.audio]);
    await this.sender?.destroy();
    this.sender = null;
  }
}

const outputs = new Map<string, Output>();

/** One create or destroy at a time, so a name is free before it's reused */
let changing: Promise<void> = Promise.resolve();
const change = (fn: () => Promise<void>) => {
  changing = changing
    .then(fn)
    .catch((err) => console.error("[ndi] worker:", err));
};

async function create(
  message: Extract<ToWorker, { type: "create" }>,
): Promise<void> {
  const { id, name, fps, transparent } = message;
  try {
    const output = new Output(id, await loadGrandiose(), { fps, transparent });
    await output.start(name);
    outputs.set(id, output);
    post({ type: "created", id });
  } catch (err) {
    post({
      type: "failed",
      id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

port.on("message", (message: ToWorker) => {
  switch (message.type) {
    case "create":
      change(() => create(message));
      break;
    case "destroy":
      change(async () => {
        const output = outputs.get(message.id);
        outputs.delete(message.id);
        await output?.destroy();
      });
      break;
    case "options":
      outputs.get(message.id)?.setOptions(message);
      break;
    case "frame":
      outputs.get(message.id)?.setFrame(message);
      break;
    case "audio":
      outputs
        .get(message.id)
        ?.sendAudio(message.data, message.channels, message.sampleRate);
      break;
  }
});
