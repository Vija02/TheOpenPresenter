import SignalsmithStretch, { type StretchNode } from "signalsmith-stretch";
import stretchWorklet from "signalsmith-stretch?url";

import { type Channel, Multitrack } from "./multitrack";

/** Further from the replay than this, the sound jumps to catch up */
const DRIFT_S = 0.3;
/** Time to load before a start or seek is heard */
const START_LEAD_S = 0.3;
/** Longer than the replay's updates: it was paused */
const UPDATE_MS = 200;
const CORRECTOR_WITHIN_MS = 5000;

// Bundlers break the worklet it otherwise builds from its own source
SignalsmithStretch.moduleUrl = stretchWorklet;

export type Replay = {
  /** ms of the recording */
  position: number | null;
  playing: boolean;
  speed: number;
  channels: Channel[];
  /** By channel id */
  volumes: Map<string, number>;
  level: number;
};

type Corrector = { node: StretchNode; latency: number };

export class AudioPlayer {
  private context = new AudioContext({ latencyHint: "playback" });
  private engine: Multitrack<AudioContext>;
  /** Brings a sped-up or slowed mix back to its own pitch */
  private corrector: Promise<Corrector | null> | null = null;
  private route: { speed: number; ready: Promise<number> } | null = null;
  /** Between being sent out and reaching the speakers, in seconds */
  private delay = 0;
  private replay: Replay | null = null;
  private movedAt = 0;

  constructor(onStatus: (id: string, error: unknown) => void) {
    this.engine = new Multitrack(this.context, onStatus);
    // Browsers hold sound back until a click or key press
    window.addEventListener("pointerdown", this.resume);
    window.addEventListener("keydown", this.resume);
  }

  follow(replay: Replay) {
    const last = this.replay;
    if (replay.position !== last?.position || !last.playing) {
      this.movedAt = performance.now();
    }
    this.replay = replay;
    const { engine, context } = this;
    const { position, speed } = replay;
    engine.output.gain.value = replay.level;
    engine.setChannels(replay.channels);
    for (const [id, volume] of replay.volumes) engine.setGain(id, volume);

    if (!this.audible(replay)) {
      engine.stop();
      return;
    }
    // Its clock stands still until then
    if (context.state !== "running") {
      void context.resume();
      return;
    }
    const sent = engine.position();
    if (
      sent !== null &&
      engine.speed === speed &&
      Math.abs(sent - this.delay * 1000 * speed - position!) <=
        DRIFT_S * 1000 * speed
    ) {
      return;
    }
    engine.stop();
    const ready = this.routeFor(speed);
    void ready.then((corrector) => {
      const now = this.replay;
      if (
        this.route?.ready !== ready ||
        engine.playing ||
        !now ||
        !this.audible(now) ||
        now.speed !== speed
      ) {
        return;
      }
      const since = Math.min(performance.now() - this.movedAt, UPDATE_MS);
      const latency =
        context.baseLatency + (context.outputLatency ?? 0) + corrector;
      this.delay = latency;
      const lead = Math.max(START_LEAD_S, latency + 0.1);
      engine.start(
        now.position! + (since + lead * 1000) * speed,
        context.currentTime + lead - latency,
        speed,
      );
    });
  }

  get buffering() {
    const { replay, engine, context } = this;
    return (
      replay !== null &&
      this.audible(replay) &&
      replay.channels.length > 0 &&
      context.state === "running" &&
      (!engine.playing || engine.waiting)
    );
  }

  dispose() {
    window.removeEventListener("pointerdown", this.resume);
    window.removeEventListener("keydown", this.resume);
    this.engine.dispose();
    void this.context.close();
  }

  private resume = () => void this.context.resume();

  private stretch() {
    if (this.corrector) return this.corrector;
    const ready = async () => {
      const node = await SignalsmithStretch(this.context);
      await node.start();
      return { node, latency: await node.latency() };
    };
    // A failed worklet never says so
    const late = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Timed out")), CORRECTOR_WITHIN_MS),
    );
    this.corrector = Promise.race([ready(), late]).catch((error: unknown) => {
      console.warn("Couldn't load the pitch corrector", error);
      return null;
    });
    return this.corrector;
  }

  private audible = ({ position, playing }: Replay) =>
    position !== null && playing;

  /** Resolves to the delay the route adds, once it's in place */
  private routeFor(speed: number) {
    if (this.route?.speed === speed) return this.route.ready;
    const route = { speed, ready: Promise.resolve(0) };
    // Set first: at speed 1 the route is in place before `connect` returns
    this.route = route;
    route.ready = this.connect(speed, () => this.route === route);
    return route.ready;
  }

  private async connect(speed: number, wanted: () => boolean) {
    const { engine, context } = this;
    const corrector = speed === 1 ? null : await this.stretch();
    if (corrector) {
      await corrector.node.schedule({ semitones: -12 * Math.log2(speed) });
    }
    // Another speed was picked meanwhile
    if (!wanted()) return 0;
    engine.output.disconnect();
    if (!corrector) {
      engine.output.connect(context.destination);
      void this.corrector?.then((c) => c?.node.disconnect());
      return 0;
    }
    engine.output.connect(corrector.node);
    corrector.node.connect(context.destination);
    return corrector.latency;
  }
}
