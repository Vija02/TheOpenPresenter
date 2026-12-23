import type { Piece } from "./pieces";

export type DecoderInMessage =
  | { type: "open"; id: number; url: string }
  | { type: "close"; url: string }
  | { type: "read"; id: number; url: string; from: number; until: number }
  | { type: "next"; id: number }
  | { type: "stop"; id: number };

export type DecoderOutMessage =
  | { type: "opened"; id: number }
  /** `null` at the end */
  | { type: "piece"; id: number; piece: Piece | null }
  | { type: "failed"; id: number; message: string };
