import DecoderWorker from "./decoder.worker?worker";
import type { DecoderInMessage, DecoderOutMessage } from "./decoderProtocol";
import type { Piece } from "./pieces";

type Waiting = {
  resolve: (piece: Piece | null) => void;
  reject: (error: Error) => void;
};

/** The worker only knows its own address */
const absolute = (url: string) => new URL(url, window.location.href).href;

export class Decoder {
  private worker: Worker | null = null;
  private waiting = new Map<number, Waiting>();
  private lastId = 0;

  async open(url: string) {
    const id = ++this.lastId;
    await this.ask({ type: "open", id, url: absolute(url) });
  }

  close(url: string) {
    this.post({ type: "close", url: absolute(url) });
  }

  /** `from` and `until` are in seconds of the file */
  async *read(url: string, from: number, until: number) {
    const id = ++this.lastId;
    this.post({ type: "read", id, url: absolute(url), from, until });
    const worker = this.worker!;
    try {
      while (true) {
        if (this.worker !== worker) throw new Error("The decoder stopped");
        const piece = await this.ask({ type: "next", id });
        if (!piece) return;
        yield piece;
      }
    } finally {
      if (this.worker === worker) this.post({ type: "stop", id });
    }
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    for (const { reject } of this.waiting.values()) {
      reject(new Error("The decoder stopped"));
    }
    this.waiting.clear();
  }

  private ask(message: DecoderInMessage & { id: number }) {
    return new Promise<Piece | null>((resolve, reject) => {
      this.waiting.set(message.id, { resolve, reject });
      this.post(message);
    });
  }

  private post(message: DecoderInMessage) {
    this.worker ??= this.start();
    this.worker.postMessage(message);
  }

  private start() {
    const worker = new DecoderWorker();
    worker.onmessage = ({ data }: MessageEvent<DecoderOutMessage>) => {
      const waiting = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.type === "failed") waiting?.reject(new Error(data.message));
      else waiting?.resolve(data.type === "piece" ? data.piece : null);
    };
    // Trying a channel again starts a new one
    worker.onerror = (event) => {
      console.warn("The audio decoder failed", event.message);
      if (this.worker === worker) this.dispose();
    };
    return worker;
  }
}
