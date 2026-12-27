export const IDLE_FPS = 1;

export type ToWorker =
  | {
      type: "create";
      id: string;
      name: string;
      fps: number;
      transparent: boolean;
    }
  | { type: "options"; id: string; fps: number; transparent: boolean }
  | { type: "destroy"; id: string }
  | {
      type: "frame";
      id: string;
      data: ArrayBuffer;
      width: number;
      height: number;
    }
  /** Each channel's samples after the other, as 32-bit floats */
  | {
      type: "audio";
      id: string;
      data: ArrayBuffer;
      channels: number;
      sampleRate: number;
    };

export type FromWorker =
  | { type: "created"; id: string }
  | { type: "failed"; id: string; message: string }
  | { type: "receivers"; id: string; count: number };
