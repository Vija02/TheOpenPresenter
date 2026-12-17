// Shared by the server and the camera page. After joining, a device sends its
// camera id and secret with every request.

export const CAPTURE_PATH = "/capture";

/** Pieces are cut at chunk boundaries once they reach this size */
export const CAPTURE_PIECE_TARGET_BYTES = 2 * 1024 * 1024;
/** The server refuses bigger pieces. Leaves room for one large final chunk */
export const CAPTURE_PIECE_MAX_BYTES = 8 * 1024 * 1024;

/** `<camera id>:<secret>` */
export const CAPTURE_DEVICE_HEADER = "x-capture-device";
export const CAPTURE_SHA256_HEADER = "x-capture-sha256";

export const captureDeviceCredential = (sourceId: string, secret: string) =>
  `${sourceId}:${secret}`;

export type CaptureEndReason =
  | "stopped"
  | "interrupted"
  | "track_ended"
  | "max_duration"
  | "storage_full";

export type CaptureSourceKind = "camera" | "audio";

export type CaptureTimeResponse = { now: number };

export type CaptureErrorResponse = { error: string };

export type CapturePairRequest = {
  code: string;
  /**
   * `<browser>:<webcam>`. The browser part is random and kept by the browser,
   * so the same webcam finds the same camera again; each webcam is its own
   */
  deviceKey: string;
  label: string;
  kind?: CaptureSourceKind;
};
/** Sent with the credential of another camera of the same browser */
export type CaptureClaimRequest = Omit<CapturePairRequest, "code" | "kind">;
export type CapturePairResponse = {
  sourceId: string;
  secret: string;
  projectId: string;
};

/** The recording a camera should be part of right now */
export type CaptureDeviceTake = {
  id: string;
  startedAt: string;
  stopsAt: string | null;
};

export type CaptureDeviceState = {
  projectId: string;
  projectName: string;
  label: string;
  /** Turned off here or in the project: it doesn't record */
  isEnabled: boolean;
  take: CaptureDeviceTake | null;
  /** The next recording that starts on its own, so the page can say when */
  nextStartsAt: string | null;
};

export type CaptureDeviceUpdate = { label?: string; isEnabled?: boolean };

export type CaptureRegisterTrackRequest = {
  id: string;
  takeId: string;
  mimeType: string;
  /** Server time, in ms */
  startedAt: number;
  clockOffsetMs: number;
  audio?: CaptureAudioTrack;
};

export type CaptureAudioTrack = {
  groupId: string;
  channels: number[];
  label: string | null;
  sampleRate: number;
};

/** Where lost audio was replaced by silence */
export type CaptureDropout = {
  atFrame: number;
  frames: number;
  cause: "bufferFull" | "device";
};
export const CAPTURE_MAX_DROPOUTS = 10_000;

export type CapturePieceResponse = { contiguousPieces: number };

export type CapturePiecesResponse = {
  seqs: number[];
  contiguousPieces: number;
  ended: boolean;
};

export type CaptureHeartbeatRequest = {
  piecesRecorded: number;
  bytesRecorded: number;
};
export type CaptureHeartbeatResponse = {
  takeStopped: boolean;
  sourceEnabled: boolean;
};

export type CaptureEndRequest = {
  pieceCount: number;
  reason: CaptureEndReason;
  durationMs: number;
  /** Server time, in ms */
  endedAt: number;
  audio?: { frameCount: number; dropouts: CaptureDropout[] };
};

export const capturePaths = {
  time: `${CAPTURE_PATH}/time`,
  pair: `${CAPTURE_PATH}/pair`,
  device: `${CAPTURE_PATH}/device`,
  claim: `${CAPTURE_PATH}/device/claim`,
  tracks: `${CAPTURE_PATH}/tracks`,
  piece: (trackId: string, seq: number | string) =>
    `${CAPTURE_PATH}/tracks/${trackId}/pieces/${seq}`,
  pieces: (trackId: string) => `${CAPTURE_PATH}/tracks/${trackId}/pieces`,
  heartbeat: (trackId: string) => `${CAPTURE_PATH}/tracks/${trackId}/heartbeat`,
  end: (trackId: string) => `${CAPTURE_PATH}/tracks/${trackId}/end`,
  closing: (trackId: string) => `${CAPTURE_PATH}/tracks/${trackId}/closing`,
};

/** The camera page, with the code from the QR after `#` so it stays out of logs */
export const CAMERA_PAGE_PATH = "/camera";
export const cameraJoinPath = (code: string) => `${CAMERA_PAGE_PATH}#${code}`;
/** For members: the page sets this device up for the project itself */
export const cameraProjectPath = (projectId: string) =>
  `${CAMERA_PAGE_PATH}?project=${encodeURIComponent(projectId)}`;

/**
 * Storage key of a piece, the same for disk and S3. It includes the checksum,
 * so stored bytes always match the piece the database recorded.
 */
export const capturePieceKey = (trackId: string, seq: number, sha256: string) =>
  `captures/${trackId}/${String(seq).padStart(6, "0")}-${sha256.slice(0, 16)}`;
