import type { CaptureEndReason } from "@repo/lib";

/** Upload status goes out here so every tab sees it, not just the uploader's */
export const CAPTURE_STATUS_CHANNEL = "top-capture-status";

export type WorkerConfig = {
  origin: string;
  headers: Record<string, string>;
  deviceHeader: string;
  sha256Header: string;
  pieceTargetBytes: number;
  /** URL templates with :trackId and :seq */
  paths: { tracks: string; piece: string; pieces: string; end: string };
};

export type WorkerInMessage =
  | { type: "config"; config: WorkerConfig }
  | { type: "start"; trackId: string }
  | { type: "chunk"; trackId: string; data: ArrayBuffer; durationMs: number }
  | {
      type: "stop";
      trackId: string;
      reason: CaptureEndReason;
      endedAt: number;
      durationMs: number;
    }
  | { type: "recover"; trackId: string }
  | { type: "kick" };

export type WorkerTrackStatus = {
  id: string;
  projectId: string;
  takeId: string;
  sourceId: string;
  state: "recording" | "ended";
  sealedPieces: number;
  confirmedPieces: number;
  bytesRecorded: number;
  durationMs: number;
  error: string | null;
};

export type WorkerOutMessage =
  | { type: "status"; tracks: WorkerTrackStatus[]; online: boolean }
  | { type: "stopped"; trackId: string }
  | { type: "recovered"; trackId: string }
  | { type: "writeError"; trackId: string; quota: boolean; message: string }
  | { type: "log"; message: string };
