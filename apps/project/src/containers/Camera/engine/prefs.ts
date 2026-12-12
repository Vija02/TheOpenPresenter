import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CaptureQuality = "720p" | "1080p";

export const QUALITY_PRESETS: Record<
  CaptureQuality,
  {
    width: number;
    height: number;
    videoBitsPerSecond: number;
    audioBitsPerSecond: number;
  }
> = {
  "720p": {
    width: 1280,
    height: 720,
    videoBitsPerSecond: 2_500_000,
    audioBitsPerSecond: 128_000,
  },
  "1080p": {
    width: 1920,
    height: 1080,
    videoBitsPerSecond: 4_500_000,
    audioBitsPerSecond: 128_000,
  },
};

/** Roughly how many bytes an hour of recording takes */
export const bytesPerHour = (quality: CaptureQuality) => {
  const preset = QUALITY_PRESETS[quality];
  return ((preset.videoBitsPerSecond + preset.audioBitsPerSecond) / 8) * 3600;
};

/** A webcam of this browser that records for a project */
export type JoinedCamera = {
  sourceId: string;
  credential: string;
  projectId: string;
  webcamId: string;
};

type CapturePrefs = {
  /** Identifies this browser to the server; stays the same across visits */
  deviceKey: string;
  /** The webcam a new window starts with */
  cameraId: string | null;
  micId: string | null;
  quality: CaptureQuality;
  joined: Record<string, JoinedCamera>;
  /** The project this page opens with when its address doesn't say */
  lastProjectId: string | null;
  set: (patch: Partial<Omit<CapturePrefs, "set" | "join" | "forget">>) => void;
  join: (camera: JoinedCamera) => void;
  forget: (sourceId: string) => void;
};

const PREFS_KEY = "top-camera";

// randomUUID only exists on https pages; this still loads on http, where the
// page explains that the camera needs https
const randomId = () =>
  crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export const useCapturePrefs = create<CapturePrefs>()(
  persist(
    (set) => ({
      deviceKey: randomId(),
      cameraId: null,
      micId: null,
      quality: "1080p",
      joined: {},
      lastProjectId: null,
      set: (patch) => set(patch),
      join: (camera) =>
        set((state) => ({
          joined: { ...state.joined, [camera.sourceId]: camera },
          lastProjectId: camera.projectId,
        })),
      forget: (sourceId) =>
        set((state) => {
          const { [sourceId]: _, ...joined } = state.joined;
          return { joined };
        }),
    }),
    {
      name: PREFS_KEY,
      version: 2,
      // Cameras joined before each webcam was its own camera, or known by its
      // id, are set up again
      migrate: (persisted) => ({
        ...(persisted as CapturePrefs),
        joined: {},
        lastProjectId: null,
      }),
    },
  ),
);

// Saved straight away, so every page of this site uses the same device key
if (typeof localStorage !== "undefined" && !localStorage.getItem(PREFS_KEY)) {
  useCapturePrefs.setState({});
}

// Another window changed them
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === PREFS_KEY) void useCapturePrefs.persist.rehydrate();
  });
}

const WEBCAM_KEY = "top-camera-webcam";

const readWindowWebcam = () => {
  try {
    return sessionStorage.getItem(WEBCAM_KEY);
  } catch {
    return null;
  }
};

/**
 * The webcam this window records with, by `webcamKey`. Kept per window, so
 * two windows can record two webcams; each is its own camera in the project.
 */
export const useWindowWebcam = create<{
  webcamId: string | null;
  setWebcamId: (webcamId: string) => void;
}>()((set) => ({
  webcamId: readWindowWebcam() ?? useCapturePrefs.getState().cameraId,
  setWebcamId: (webcamId) => {
    try {
      sessionStorage.setItem(WEBCAM_KEY, webcamId);
    } catch {
      // Private mode: it lasts until the page closes
    }
    useCapturePrefs.getState().set({ cameraId: webcamId });
    set({ webcamId });
  },
}));

// Some browsers add the USB id, eg. "(046d:0825)"
const cleanLabel = (label: string) =>
  label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "").trim();

/**
 * Which webcam it is, kept across visits: its name. Browsers change device
 * ids between visits, and some on every load. Two of the same model are told
 * apart by their order.
 */
export const webcamKey = (
  device: { deviceId: string; label: string },
  all: { deviceId: string; label: string }[],
) => {
  const label = cleanLabel(device.label);
  if (!label) return device.deviceId;
  const same = all.filter((d) => cleanLabel(d.label) === label);
  const at = same.findIndex((d) => d.deviceId === device.deviceId);
  return at > 0 ? `${label} #${at + 1}` : label;
};

const listWebcams = async () =>
  (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(
    (d) => d.kind === "videoinput",
  );

/** The id to open a webcam with this visit, if it's plugged in */
export const deviceIdOf = async (key: string) => {
  const webcams = await listWebcams();
  return (
    webcams.find((d) => webcamKey(d, webcams) === key)?.deviceId ??
    webcams.find((d) => d.deviceId === key)?.deviceId ??
    null
  );
};

export const webcamKeyOf = async (track: MediaStreamTrack) => {
  const deviceId = track.getSettings().deviceId;
  const webcams = await listWebcams();
  const device = webcams.find((d) => d.deviceId === deviceId);
  if (device) return webcamKey(device, webcams);
  return cleanLabel(track.label) || deviceId || null;
};

/** What the server knows this webcam of this browser by */
export const deviceKeyFor = async (webcamId: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(webcamId),
  );
  const hex = [...new Uint8Array(digest).slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${useCapturePrefs.getState().deviceKey}:${hex}`;
};

const isPhoneOrTablet = () =>
  /iPhone|iPad|Android/.test(navigator.userAgent) ||
  // iPads say they're Macs
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Eg. "iPhone", "Pixel 8", "Mac". Android only says its model when asked */
const deviceName = async () => {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (isPhoneOrTablet() && /Macintosh/.test(ua))) {
    return "iPad";
  }
  if (/Android/.test(ua)) {
    const asked: string | undefined = await (navigator as any).userAgentData
      ?.getHighEntropyValues?.(["model"])
      .then((v: { model?: string }) => v.model)
      .catch(() => undefined);
    // Newer browsers hide it in the user agent as "K"
    const said = /Android [^;)]*; ([^;)]+?)(?: Build[^;)]*)?\)/.exec(ua)?.[1];
    return (
      asked ||
      (said && said !== "K" ? said : null) ||
      (/Mobile/.test(ua) ? "Android phone" : "Android tablet")
    );
  }
  if (/CrOS/.test(ua)) return "Chromebook";
  if (/Mac/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows PC";
  return "Computer";
};

/** "front" or "back" from a phone camera's name, eg. "Back Ultra Wide Camera" */
const sideOf = (webcamLabel: string) =>
  /facing (front|back)/i.exec(webcamLabel)?.[1]?.toLowerCase() ??
  (webcamLabel
    .replace(/camera/i, "")
    .trim()
    .toLowerCase() ||
    null);

/**
 * A camera's name until someone renames it: the phone ("iPhone", "iPhone
 * (front)" when it has more than one) or the webcam ("Logitech C920").
 */
export const labelFor = async (key: string) => {
  const webcams = await listWebcams();
  const webcam = webcams.find((d) => webcamKey(d, webcams) === key);
  const webcamLabel = webcam ? cleanLabel(webcam.label) : null;
  const device = await deviceName();
  if (isPhoneOrTablet()) {
    const side = webcams.length > 1 && webcamLabel ? sideOf(webcamLabel) : null;
    return (side ? `${device} (${side})` : device).slice(0, 100);
  }
  return (webcamLabel || `${device} camera`).slice(0, 100);
};

/** Phones start with the back camera: it's the one for filming the room */
export const preferBackCamera = isPhoneOrTablet;

export const isPortraitPhone = () =>
  isPhoneOrTablet() && window.matchMedia("(orientation: portrait)").matches;
