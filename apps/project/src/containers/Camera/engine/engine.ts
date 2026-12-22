// Lives outside React so recording carries on whatever the UI is showing
import {
  CAPTURE_DEVICE_HEADER,
  CAPTURE_PIECE_TARGET_BYTES,
  CAPTURE_SHA256_HEADER,
  CaptureEndReason,
  appData,
  capturePaths,
} from "@repo/lib";
import { logger } from "@repo/observability";
import { create } from "zustand";

import { CaptureApiError, cameraApi, measureClockOffset } from "./api";
import { JournalTrack, journal } from "./journal";
import {
  QUALITY_PRESETS,
  deviceIdOf,
  isPortraitPhone,
  preferBackCamera,
  useCapturePrefs,
  useWindowWebcam,
  webcamKeyOf,
} from "./prefs";
import { CAPTURE_STATUS_CHANNEL } from "./workerProtocol";
import type {
  WorkerConfig,
  WorkerOutMessage,
  WorkerTrackStatus,
} from "./workerProtocol";

const MAX_RECORDING_MS = 4 * 60 * 60 * 1000;
/** Stop before the browser refuses writes */
const MIN_FREE_BYTES = 300 * 1024 * 1024;
const HEARTBEAT_MS = 10_000;
const CHUNK_MS = 1000;
const KEYFRAME_MS = 2000;
const recorderLockName = (trackId: string) => `top-capture-recorder:${trackId}`;

// WebM first: joining its chunks back together is well proven. Safari only
// records MP4, which it writes in fragments that join the same way
const MIME_TYPES = [
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=vp9,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

export const pickMimeType = () =>
  typeof MediaRecorder === "undefined"
    ? null
    : (MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null);

export type CaptureSupport = { ok: boolean; problems: string[] };

export const checkSupport = async (): Promise<CaptureSupport> => {
  const problems: string[] = [];
  if (!window.isSecureContext) {
    // Browsers only give the camera to https pages, or this computer's own
    return {
      ok: false,
      problems: [
        "Browsers only allow the camera on a secure (https) address. Open the project from the cloud and scan its code instead.",
      ],
    };
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    problems.push("This browser can't use a camera here.");
  }
  if (!pickMimeType()) problems.push("This browser can't record video.");
  if (!navigator.storage?.getDirectory || typeof Worker === "undefined") {
    problems.push("This browser can't save recordings on this device.");
  }
  if (!navigator.locks) problems.push("This browser is too old to record.");
  if (typeof indexedDB === "undefined") {
    problems.push("This browser can't save recordings on this device.");
  }
  try {
    const { quota } = await navigator.storage.estimate();
    // Private windows get very little space. Firefox gives little until asked
    // to keep data, so the bar is low and the page warns as space runs out
    if (quota !== undefined && quota < 300 * 1024 * 1024) {
      problems.push(
        "There's almost no space to save recordings. Private windows can't record.",
      );
    }
  } catch {
    // Estimate isn't available everywhere
  }
  return { ok: problems.length === 0, problems: Array.from(new Set(problems)) };
};

export type ActiveRecording = {
  trackId: string;
  projectId: string;
  takeId: string;
  sourceId: string;
  credential: string;
  startedLocalAt: number;
};

type CaptureState = {
  stream: MediaStream | null;
  streamError: string | null;
  recording: ActiveRecording | null;
  /** Why the last recording on this device stopped by itself */
  lastStop: {
    reason: CaptureEndReason;
    message: string;
    /** The recording it stopped in: only that one waits for a tap */
    takeId: string;
  } | null;
  uploads: WorkerTrackStatus[];
  online: boolean;
  /** Tracks this tab found cut off when it opened */
  interrupted: Pick<JournalTrack, "projectId" | "takeId" | "sourceId">[];
  storage: { quota: number; usage: number; persisted: boolean } | null;
};

export const useCaptureState = create<CaptureState>(() => ({
  stream: null,
  streamError: null,
  recording: null,
  lastStop: null,
  uploads: [],
  online: true,
  interrupted: [],
  storage: null,
}));

export type CaptureEngineOptions = {
  createWorker: () => Worker;
};

class CaptureEngine {
  private worker: Worker | null = null;
  private recorder: MediaRecorder | null = null;
  private releaseLock: (() => void) | null = null;
  private wakeLock: any = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private clockOffsetMs = 0;
  private stopping: Promise<void> | null = null;
  /** Between deciding to record and the recorder running */
  private starting = false;
  private stoppedResolvers = new Map<string, () => void>();
  private initPromise: Promise<void> | null = null;
  // Chunks are read one after another so they reach the worker in order
  private chunkChain: Promise<void> = Promise.resolve();

  /** Each app makes the worker: only its bundler knows where the file is */
  init(options: CaptureEngineOptions) {
    if (!this.initPromise) this.initPromise = this.doInit(options);
    return this.initPromise;
  }

  private async doInit({ createWorker }: CaptureEngineOptions) {
    this.worker = createWorker();
    this.worker.onmessage = (event: MessageEvent<WorkerOutMessage>) =>
      this.onWorkerMessage(event.data);
    this.sendConfig();
    if (typeof BroadcastChannel !== "undefined") {
      new BroadcastChannel(CAPTURE_STATUS_CHANNEL).onmessage = (
        event: MessageEvent<WorkerOutMessage>,
      ) => this.onWorkerMessage(event.data);
    }

    window.addEventListener("beforeunload", this.onBeforeUnload);
    window.addEventListener("pagehide", this.onPageHide);
    document.addEventListener("visibilitychange", this.onVisibilityChange);

    await this.recoverInterrupted();
    // Another window recording here may crash while this one stays open
    setInterval(() => void this.recoverInterrupted(), 30_000);
    void this.refreshStorage();
  }

  private sendConfig() {
    const config: WorkerConfig = {
      origin: window.location.origin,
      headers: appData.getProxyConfig().headers,
      deviceHeader: CAPTURE_DEVICE_HEADER,
      sha256Header: CAPTURE_SHA256_HEADER,
      pieceTargetBytes: CAPTURE_PIECE_TARGET_BYTES,
      paths: {
        tracks: capturePaths.tracks,
        piece: capturePaths.piece(":trackId", ":seq"),
        pieces: capturePaths.pieces(":trackId"),
        end: capturePaths.end(":trackId"),
      },
    };
    this.worker?.postMessage({ type: "config", config });
  }

  private onWorkerMessage(message: WorkerOutMessage) {
    switch (message.type) {
      case "status":
        useCaptureState.setState({
          uploads: message.tracks,
          online: message.online,
        });
        break;
      case "stopped":
        this.stoppedResolvers.get(message.trackId)?.();
        this.stoppedResolvers.delete(message.trackId);
        break;
      case "writeError":
        logger.error({ message }, "capture: couldn't save to this device");
        void this.stop(message.quota ? "storage_full" : "interrupted", {
          message: message.quota
            ? "This device ran out of space."
            : "Couldn't save the recording on this device.",
        });
        break;
      case "log":
        logger.warn({ message: message.message }, "capture worker");
        break;
    }
  }

  /** Recording, but its recorder lock is free: cut off by a crash or close */
  private async recoverInterrupted() {
    const tracks = await journal.all();
    const recording = tracks.filter((t) => t.state === "recording");
    if (recording.length === 0) return;
    const held = new Set(
      ((await navigator.locks.query()).held ?? []).map((l) => l.name),
    );
    const interrupted = recording.filter(
      (t) => !held.has(recorderLockName(t.id)),
    );
    if (interrupted.length === 0) return;
    for (const track of interrupted) {
      this.worker?.postMessage({ type: "recover", trackId: track.id });
    }
    useCaptureState.setState((s) => ({
      interrupted: [
        ...s.interrupted,
        ...interrupted.map(({ projectId, takeId, sourceId }) => ({
          projectId,
          takeId,
          sourceId,
        })),
      ],
    }));
  }

  clearInterrupted(takeId: string) {
    useCaptureState.setState((s) => ({
      interrupted: s.interrupted.filter((t) => t.takeId !== takeId),
    }));
  }

  async refreshStorage() {
    try {
      const [{ quota = 0, usage = 0 }, persisted] = await Promise.all([
        navigator.storage.estimate(),
        navigator.storage.persisted?.() ?? Promise.resolve(false),
      ]);
      useCaptureState.setState({ storage: { quota, usage, persisted } });
      return { quota, usage };
    } catch {
      return null;
    }
  }

  /** Asks the browser not to clear our recordings when space runs low */
  async requestPersistence() {
    try {
      await navigator.storage.persist?.();
    } catch {
      // Not every browser offers it
    }
    void this.refreshStorage();
  }

  async canOpenWithoutPrompt() {
    try {
      const [camera, mic] = await Promise.all([
        navigator.permissions.query({ name: "camera" as PermissionName }),
        navigator.permissions.query({ name: "microphone" as PermissionName }),
      ]);
      return camera.state === "granted" && mic.state === "granted";
    } catch {
      // Some browsers can't be asked. Device names only show once allowed
      const devices = await navigator.mediaDevices
        .enumerateDevices()
        .catch(() => []);
      const named = (kind: MediaDeviceKind) =>
        devices.some((d) => d.kind === kind && d.label);
      return named("videoinput") && named("audioinput");
    }
  }

  private opening: Promise<MediaStream> | null = null;
  private openedPortrait = false;

  /** Turned the phone: reopen to film the other way, unless it's recording */
  async followOrientation() {
    const stream = useCaptureState.getState().stream;
    if (!stream?.active || this.recorder || this.starting) return;
    if (isPortraitPhone() !== this.openedPortrait) await this.reopenCamera();
  }

  async openCamera() {
    const current = useCaptureState.getState().stream;
    if (current?.active) return current;
    // The preview and a recording can both ask at once: open it only once
    this.opening ??= this.openStream().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async openStream() {
    const { micId, quality } = useCapturePrefs.getState();
    const key = useWindowWebcam.getState().webcamId;
    const preset = QUALITY_PRESETS[quality];
    try {
      const cameraId = key ? await deviceIdOf(key) : null;
      this.openedPortrait = isPortraitPhone();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(cameraId
            ? { deviceId: { ideal: cameraId } }
            : preferBackCamera()
              ? { facingMode: { ideal: "environment" } }
              : {}),
          // A phone held upright films upright, like its own camera app
          ...(isPortraitPhone()
            ? {
                width: { ideal: preset.height },
                height: { ideal: preset.width },
                aspectRatio: { ideal: preset.height / preset.width },
              }
            : {
                width: { ideal: preset.width },
                height: { ideal: preset.height },
              }),
          frameRate: { ideal: 30 },
        },
        audio: micId ? { deviceId: { ideal: micId } } : true,
      });
      // The webcam it really opened decides which camera this is
      const track = stream.getVideoTracks()[0];
      const opened = track ? await webcamKeyOf(track) : null;
      if (opened && opened !== key) {
        useWindowWebcam.getState().setWebcamId(opened);
      }
      useCaptureState.setState({ stream, streamError: null });
      return stream;
    } catch (err: any) {
      logger.warn(
        { err, name: err?.name },
        "capture: couldn't open the camera",
      );
      const message =
        err?.name === "NotAllowedError"
          ? "The camera or microphone was blocked. Allow both in the browser to continue."
          : err?.name === "NotFoundError"
            ? "No camera found."
            : // Usually another app or tab has it: most systems let only one use it
              err?.name === "NotReadableError" || err?.name === "AbortError"
              ? "The camera or microphone is in use by another app or tab. Close it, then try again."
              : "Couldn't open the camera.";
      useCaptureState.setState({ streamError: message });
      throw err;
    }
  }

  closeCamera() {
    if (this.recorder || this.starting) return;
    useCaptureState
      .getState()
      .stream?.getTracks()
      .forEach((t) => t.stop());
    useCaptureState.setState({ stream: null });
  }

  async reopenCamera() {
    if (this.recorder || this.starting) return;
    this.closeCamera();
    await this.openCamera();
  }

  async start(params: Omit<ActiveRecording, "trackId" | "startedLocalAt">) {
    // The next part starts as the last one stops: wait rather than skip it
    if (this.stopping) await this.stopping.catch(() => {});
    if (this.recorder || this.starting) return;
    this.starting = true;
    try {
      await this.startRecorder(params);
    } finally {
      this.starting = false;
    }
  }

  private async startRecorder(
    params: Omit<ActiveRecording, "trackId" | "startedLocalAt">,
  ) {
    const mimeType = pickMimeType();
    if (!mimeType) throw new Error("This browser can't record video");
    try {
      this.clockOffsetMs = await measureClockOffset();
    } catch {
      // Offline: keep the last offset we measured
    }
    // Opened after the wait, so it's the stream as it is now
    const stream = await this.openCamera();
    const { quality } = useCapturePrefs.getState();
    const preset = QUALITY_PRESETS[quality];

    const trackId = crypto.randomUUID();
    const startedLocalAt = Date.now();
    const track: JournalTrack = {
      id: trackId,
      credential: params.credential,
      projectId: params.projectId,
      takeId: params.takeId,
      sourceId: params.sourceId,
      mimeType,
      startedAt: startedLocalAt + this.clockOffsetMs,
      clockOffsetMs: this.clockOffsetMs,
      createdAt: startedLocalAt,
      state: "recording",
      endReason: null,
      endedAt: null,
      sealedPieces: 0,
      bytesRecorded: 0,
      durationMs: 0,
      registered: false,
      confirmed: [],
      endAcked: false,
      error: null,
    };
    // Held for as long as this tab records. If it's free, the recorder died.
    // Taken before the journal entry, so no tab sees it unlocked and recovers it
    await new Promise<void>((acquired) => {
      void navigator.locks.request(recorderLockName(trackId), () => {
        acquired();
        return new Promise<void>((release) => {
          this.releaseLock = release;
        });
      });
    });
    try {
      await journal.put(track);
    } catch (err) {
      this.releaseLock?.();
      this.releaseLock = null;
      throw err;
    }

    this.worker!.postMessage({ type: "start", trackId });
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: preset.videoBitsPerSecond,
        audioBitsPerSecond: preset.audioBitsPerSecond,
        videoKeyFrameIntervalDuration: KEYFRAME_MS,
      } as MediaRecorderOptions);
    } catch (err) {
      await this.abandonTrack(trackId);
      throw err;
    }
    recorder.ondataavailable = (event) => {
      if (!event.data.size) return;
      const blob = event.data;
      const durationMs = Date.now() - startedLocalAt;
      this.chunkChain = this.chunkChain
        .then(async () => {
          const data = await blob.arrayBuffer();
          this.worker?.postMessage(
            { type: "chunk", trackId, data, durationMs },
            [data],
          );
        })
        .catch((err) => {
          // A lost chunk breaks the file; a rejected chain would also block stop
          logger.error({ err }, "capture: couldn't read a recorded chunk");
          void this.stop("interrupted", { message: "The recording stopped." });
        });
    };
    recorder.onerror = (event: any) => {
      logger.error({ err: event?.error }, "capture: recorder error");
      void this.stop("interrupted", { message: "The recording stopped." });
    };
    for (const mediaTrack of stream.getTracks()) {
      mediaTrack.onended = () =>
        void this.stop("track_ended", {
          message: "The camera or microphone disconnected.",
        });
    }

    try {
      recorder.start(CHUNK_MS);
    } catch (err) {
      await this.abandonTrack(trackId);
      throw err;
    }
    this.recorder = recorder;
    useCaptureState.setState({
      recording: { ...params, trackId, startedLocalAt },
      lastStop: null,
    });
    this.worker!.postMessage({ type: "kick" });

    this.timers.push(
      setInterval(() => void this.heartbeat(), HEARTBEAT_MS),
      setInterval(() => void this.checkLimits(), 30_000),
    );
    void this.acquireWakeLock();
    void this.heartbeat();
  }

  /** A track whose recorder never ran: ended with nothing in it */
  private async abandonTrack(trackId: string) {
    const stopped = new Promise<void>((resolve) =>
      this.stoppedResolvers.set(trackId, resolve),
    );
    this.worker?.postMessage({
      type: "stop",
      trackId,
      reason: "interrupted",
      endedAt: Date.now() + this.clockOffsetMs,
      durationMs: 0,
    });
    await stopped;
    this.releaseLock?.();
    this.releaseLock = null;
  }

  async stop(reason: CaptureEndReason, info?: { message: string }) {
    if (this.stopping) return this.stopping;
    const recorder = this.recorder;
    const recording = useCaptureState.getState().recording;
    if (!recorder || !recording) return;

    this.stopping = (async () => {
      this.timers.forEach(clearInterval);
      this.timers = [];
      for (const mediaTrack of recorder.stream.getTracks()) {
        mediaTrack.onended = null;
      }
      // The last chunk arrives before `stop` fires
      await new Promise<void>((resolve) => {
        recorder.addEventListener("stop", () => resolve(), { once: true });
        if (recorder.state === "inactive") resolve();
        else recorder.stop();
      });
      // The final chunk's message must go out before the stop message
      await new Promise((resolve) => setTimeout(resolve, 0));
      await this.chunkChain;

      const stopped = new Promise<void>((resolve) =>
        this.stoppedResolvers.set(recording.trackId, resolve),
      );
      this.worker?.postMessage({
        type: "stop",
        trackId: recording.trackId,
        reason,
        endedAt: Date.now() + this.clockOffsetMs,
        durationMs: Date.now() - recording.startedLocalAt,
      });
      await stopped;

      this.releaseLock?.();
      this.releaseLock = null;
      this.recorder = null;
      void this.wakeLock?.release?.().catch?.(() => {});
      this.wakeLock = null;
      useCaptureState.setState({
        recording: null,
        lastStop: info
          ? { reason, message: info.message, takeId: recording.takeId }
          : null,
      });
      if (reason === "track_ended") this.closeCamera();
    })();
    try {
      await this.stopping;
    } finally {
      this.stopping = null;
    }
  }

  get isRecording() {
    return !!this.recorder;
  }

  private async heartbeat() {
    const recording = useCaptureState.getState().recording;
    if (!recording) return;
    const track = await journal.get(recording.trackId);
    if (!track) return;
    try {
      const res = await cameraApi.heartbeat(
        recording.trackId,
        track.credential,
        {
          piecesRecorded: track.sealedPieces,
          bytesRecorded: track.bytesRecorded,
        },
      );
      // Backs up the page's own check: a missed one can't leave us recording
      if (res.takeStopped || !res.sourceEnabled) void this.stop("stopped");
    } catch (err) {
      // Removed from the project: what it records could never upload
      if (err instanceof CaptureApiError && err.status === 401) {
        void this.stop("stopped", {
          message: "This camera was disconnected from the project.",
        });
      }
      // Otherwise not registered yet, or offline: recording carries on
    }
  }

  private async checkLimits() {
    const recording = useCaptureState.getState().recording;
    if (!recording) return;
    if (Date.now() - recording.startedLocalAt > MAX_RECORDING_MS) {
      void this.stop("max_duration", {
        message: "Recording stopped after 4 hours.",
      });
      return;
    }
    const storage = await this.refreshStorage();
    if (storage && storage.quota - storage.usage < MIN_FREE_BYTES) {
      void this.stop("storage_full", {
        message: "This device is almost out of space.",
      });
    }
  }

  private async acquireWakeLock() {
    try {
      this.wakeLock = await (navigator as any).wakeLock?.request("screen");
    } catch {
      // Not supported, or the page is hidden
    }
  }

  private onVisibilityChange = () => {
    // Browsers drop the wake lock when the page is hidden
    if (document.visibilityState === "visible" && this.recorder) {
      void this.acquireWakeLock();
    }
  };

  private onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!this.recorder) return;
    event.preventDefault();
    event.returnValue = "";
  };

  private onPageHide = () => {
    const recording = useCaptureState.getState().recording;
    if (recording) cameraApi.closing(recording.trackId, recording.credential);
  };
}

export const captureEngine = new CaptureEngine();
