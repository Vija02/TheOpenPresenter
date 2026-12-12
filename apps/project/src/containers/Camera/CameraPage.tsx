import {
  useCameraCurrentUserQuery,
  useRegisterCaptureCameraMutation,
} from "@repo/graphql";
import {
  Alert,
  Button,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverMenuItem,
  PopoverTrigger,
  cn,
} from "@repo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MdCheck,
  MdCloudOff,
  MdCloudUpload,
  MdExpandLess,
  MdInfoOutline,
  MdLinkOff,
  MdMic,
  MdMoreVert,
  MdPowerSettingsNew,
  MdVideocam,
  MdVideocamOff,
} from "react-icons/md";
import { toast } from "react-toastify";
import { useLocation, useSearch } from "wouter";

import "./CameraPage.css";
import { CaptureApiError, cameraApi } from "./engine/api";
import {
  CaptureSupport,
  captureEngine,
  checkSupport,
  useCaptureState,
} from "./engine/engine";
import { formatBytes, formatDuration } from "./engine/format";
import { journal } from "./engine/journal";
import {
  CaptureQuality,
  JoinedCamera,
  bytesPerHour,
  deviceKeyFor,
  labelFor,
  useCapturePrefs,
  useWindowWebcam,
  webcamKey,
} from "./engine/prefs";
import CaptureWorker from "./engine/worker?worker";
import {
  useCameraConnection,
  useCameraFollower,
  useCameraPreview,
} from "./useCamera";

const createWorker = () => new CaptureWorker();

const errorMessage = (err: unknown) =>
  (err as Error)?.message ?? "Something went wrong";

const useNow = (intervalMs = 1000) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
};

const formatWhen = (iso: string) => {
  const at = new Date(iso);
  const time = at.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return at.toDateString() === new Date().toDateString()
    ? time
    : `${at.toLocaleDateString(undefined, { weekday: "long" })} ${time}`;
};

type CameraTarget =
  | { kind: "loading" }
  | { kind: "camera"; camera: JoinedCamera }
  | { kind: "webcam" }
  | { kind: "noProject" }
  | { kind: "login" }
  | { kind: "error"; message: string };

const cameraUrl = (params: Record<string, string>) =>
  `${window.location.pathname}?${new URLSearchParams({
    // Keeps the proxy settings and anything else the page was opened with
    ...Object.fromEntries(
      [...new URLSearchParams(window.location.search)].filter(
        ([key]) => !["camera", "project"].includes(key),
      ),
    ),
    ...params,
  }).toString()}`;

/**
 * Sets the camera up by itself, first time or after removal: via another
 * camera of this browser in the project, a logged-in member, or the QR `#code`.
 */
const useCameraTarget = (): CameraTarget => {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const projectId = params.get("project");
  const joined = useCapturePrefs((s) => s.joined);
  const lastProjectId = useCapturePrefs((s) => s.lastProjectId);
  const webcamId = useWindowWebcam((s) => s.webcamId);
  const [code, setCode] = useState(() => window.location.hash.slice(1));
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const [{ data, fetching }] = useCameraCurrentUserQuery();
  const [, registerCaptureCamera] = useRegisterCaptureCameraMutation();
  const loggedIn = !!data?.currentUser;
  const checkingLogin = fetching && !data;

  const camera = Object.values(joined).find(
    (c) => c.projectId === projectId && c.webcamId === webcamId,
  );
  const sibling = Object.values(joined).find((c) => c.projectId === projectId);
  const canJoin =
    !!webcamId &&
    !error &&
    (!!code ||
      (!!projectId && !camera && !checkingLogin && (!!sibling || loggedIn)));

  useEffect(() => setError(null), [projectId]);

  useEffect(() => {
    if (!projectId && !code && lastProjectId) {
      navigate(cameraUrl({ project: lastProjectId }), { replace: true });
    }
  }, [projectId, code, lastProjectId, navigate]);

  useEffect(() => {
    if (!canJoin || !webcamId || busy.current) return;
    busy.current = true;
    void (async () => {
      const prefs = useCapturePrefs.getState();
      try {
        const deviceKey = await deviceKeyFor(webcamId);
        const label = await labelFor(webcamId);
        let result: { sourceId: string; secret: string; projectId: string };
        if (code) {
          result = await cameraApi.pair({ code, deviceKey, label });
        } else if (sibling && !loggedIn) {
          // A member goes the other way: it also brings back a disconnected one
          try {
            result = await cameraApi.claim(sibling.credential, {
              deviceKey,
              label,
            });
          } catch (err) {
            if (!(err instanceof CaptureApiError && err.status === 401)) {
              throw err;
            }
            // That one was removed: try the next way
            busy.current = false;
            prefs.forget(sibling.sourceId);
            return;
          }
        } else {
          const credential = (
            await registerCaptureCamera({
              projectId: projectId!,
              deviceKey,
              label,
            })
          )?.registerCaptureCamera?.string;
          if (!credential) throw new Error("Couldn't set up this camera");
          const [sourceId, secret] = credential.split(":");
          result = {
            sourceId: sourceId!,
            secret: secret!,
            projectId: projectId!,
          };
        }
        const credential = `${result.sourceId}:${result.secret}`;
        prefs.join({
          sourceId: result.sourceId,
          credential,
          projectId: result.projectId,
          webcamId,
        });
        // Set up again gives a new secret; recordings still to upload need it
        await journal
          .setCredential(result.sourceId, credential)
          .catch(() => {});
        if (code) {
          setCode("");
          navigate(cameraUrl({ project: result.projectId }), { replace: true });
        }
      } catch (err) {
        // An old code on a device that's already a camera: just open that
        const fallback = useCapturePrefs.getState().lastProjectId;
        if (
          code &&
          fallback &&
          err instanceof CaptureApiError &&
          err.status === 404
        ) {
          setCode("");
          navigate(cameraUrl({ project: fallback }), { replace: true });
          return;
        }
        setError(errorMessage(err));
      } finally {
        busy.current = false;
      }
    })();
  }, [
    canJoin,
    code,
    projectId,
    webcamId,
    sibling,
    loggedIn,
    registerCaptureCamera,
    navigate,
  ]);

  if (error) return { kind: "error", message: error };
  if (!code && !projectId) {
    return lastProjectId ? { kind: "loading" } : { kind: "noProject" };
  }
  if (!code && !sibling && !loggedIn) {
    return checkingLogin ? { kind: "loading" } : { kind: "login" };
  }
  // Which webcam decides which camera, so it has to be allowed first
  if (!webcamId) return { kind: "webcam" };
  if (camera && !code) return { kind: "camera", camera };
  return { kind: "loading" };
};

/**
 * One camera page per camera in this browser: two would record the same
 * camera twice. A second window waits, and takes over once the first closes.
 */
const useOnlyWindow = (sourceId: string) => {
  const [state, setState] = useState<"checking" | "only" | "taken">("checking");
  useEffect(() => {
    if (!navigator.locks) {
      setState("only");
      return;
    }
    const controller = new AbortController();
    let release: (() => void) | null = null;
    navigator.locks
      .request(
        `top-camera-page:${sourceId}`,
        { signal: controller.signal },
        () => {
          setState("only");
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        },
      )
      .catch(() => {
        // Aborted on unmount
      });
    const timer = setTimeout(
      () => setState((s) => (s === "checking" ? "taken" : s)),
      1000,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
      release?.();
    };
  }, [sourceId]);
  return state;
};

const useSupport = () => {
  const [support, setSupport] = useState<CaptureSupport | null>(null);
  useEffect(() => {
    let cancelled = false;
    void checkSupport().then((s) => {
      if (cancelled) return;
      setSupport(s);
      // Also finishes uploads left from an earlier visit
      if (s.ok) void captureEngine.init({ createWorker });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return support;
};

const useDevices = (stream: MediaStream | null) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!navigator.mediaDevices) return;
    const load = () =>
      navigator.mediaDevices
        .enumerateDevices()
        .then(setDevices)
        .catch(() => {});
    void load();
    navigator.mediaDevices.addEventListener("devicechange", load);
    return () =>
      navigator.mediaDevices.removeEventListener("devicechange", load);
    // Names only appear once the camera has been allowed
  }, [stream]);
  return devices;
};

export const CameraPage = () => {
  const target = useCameraTarget();

  switch (target.kind) {
    case "loading":
      return (
        <Shell>
          <p className="text-secondary text-sm">Setting up this camera…</p>
        </Shell>
      );
    case "error":
      return (
        <Shell>
          <Alert
            variant="warning"
            title="Couldn't set up this camera"
            subtitle={target.message}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.location.reload()}
              >
                Try again
              </Button>
            }
          />
        </Shell>
      );
    case "login":
      return (
        <Shell>
          <div className="camera-empty">
            <MdVideocam className="size-10 text-secondary" />
            <p className="font-medium">Use this device as a camera</p>
            <p className="text-sm text-secondary">
              Log in to connect this device to the project, or scan the code
              from Connect in the project's Cameras.
            </p>
            <Button className="mt-2" asChild>
              <a
                href={`/login?next=${encodeURIComponent(
                  window.location.pathname + window.location.search,
                )}`}
              >
                Log in
              </a>
            </Button>
          </div>
        </Shell>
      );
    case "webcam":
      return <AllowWebcam />;
    case "noProject":
      return (
        <Shell>
          <div className="camera-empty">
            <MdVideocam className="size-10 text-secondary" />
            <p className="font-medium">Use this device as a camera</p>
            <p className="text-sm text-secondary">
              In the project, press Connect next to Cameras. Then scan the code,
              or use this computer.
            </p>
          </div>
        </Shell>
      );
    case "camera":
      return <OnlyWindow camera={target.camera} />;
  }
};

/** Only the first time: which webcam it is decides which camera */
const AllowWebcam = () => {
  const streamError = useCaptureState((s) => s.streamError);
  const support = useSupport();
  const allow = useCallback(async () => {
    try {
      await captureEngine.requestPersistence();
      await captureEngine.openCamera();
    } catch {
      // The message shows below
    }
  }, []);
  useEffect(() => {
    void captureEngine.canOpenWithoutPrompt().then((ok) => {
      if (ok) void allow();
    });
  }, [allow]);

  return (
    <Shell>
      <div className="camera-empty">
        <MdVideocam className="size-10 text-secondary" />
        <p className="font-medium">Use this device as a camera</p>
        {support && !support.ok ? (
          <p className="text-sm text-secondary">{support.problems.join(" ")}</p>
        ) : (
          <>
            <p className="text-sm text-secondary">
              Allow the camera and microphone to start.
            </p>
            <Button className="mt-2" onClick={() => void allow()}>
              Allow camera
            </Button>
          </>
        )}
        {streamError && <p className="text-sm text-secondary">{streamError}</p>}
      </div>
    </Shell>
  );
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="camera-page">{children}</div>
);

const OnlyWindow = ({ camera }: { camera: JoinedCamera }) => {
  const state = useOnlyWindow(camera.sourceId);
  if (state === "checking") return null;
  if (state === "taken") {
    return (
      <Shell>
        <Alert
          variant="warning"
          title="This camera is already open in another window"
          subtitle="Use that window, or pick another camera for this one. It takes over if you close the other."
        />
        <WebcamSelect />
      </Shell>
    );
  }
  return <Camera key={camera.credential} camera={camera} />;
};

/** Each webcam is its own camera: picking another switches to that camera */
const switchWebcam = (webcamId: string) => {
  useWindowWebcam.getState().setWebcamId(webcamId);
  void captureEngine.reopenCamera().catch(() => {});
};

const WebcamSelect = ({ disabled }: { disabled?: boolean }) => {
  const stream = useCaptureState((s) => s.stream);
  const webcamId = useWindowWebcam((s) => s.webcamId);
  const webcams = useDevices(stream).filter((d) => d.kind === "videoinput");
  return (
    <select
      id="camera-device"
      aria-label="Camera"
      className="camera-select"
      value={webcamId ?? ""}
      disabled={disabled}
      onChange={(e) => switchWebcam(e.target.value)}
    >
      {!webcams.some((d) => webcamKey(d, webcams) === webcamId) && (
        <option value={webcamId ?? ""}>This camera</option>
      )}
      {webcams.map((d) => (
        <option key={d.deviceId} value={webcamKey(d, webcams)}>
          {d.label || "Camera"}
        </option>
      ))}
    </select>
  );
};

/** Some backlog is normal while recording; two limits stop it flickering */
const BEHIND_START = 20 * 1024 * 1024;
const BEHIND_END = 4 * 1024 * 1024;
const useBehind = (toUpload: number, recording: boolean, online: boolean) => {
  const behind = useRef(false);
  if (!recording) behind.current = toUpload > 0;
  else if (!online && toUpload > 0) behind.current = true;
  else if (toUpload > BEHIND_START) behind.current = true;
  else if (toUpload < BEHIND_END) behind.current = false;
  return behind.current;
};

const useMediaQuery = (query: string) => {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
};

/** Keep in step with CameraPage.css */
const SIDEWAYS_QUERY = "(orientation: landscape) and (max-height: 32rem)";

/** Menus open away from the buttons: up from the bottom bar, left of the rail */
const useMenuSide = () =>
  useMediaQuery(SIDEWAYS_QUERY) ? ("left" as const) : ("top" as const);

const DeviceMenu = ({
  icon,
  title,
  devices,
  value,
  withDefault,
  disabled,
  onChange,
  keyOf,
}: {
  icon: React.ReactNode;
  title: string;
  devices: MediaDeviceInfo[];
  value: string;
  withDefault?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  /** What `value` holds for a device; its id unless said */
  keyOf?: (device: MediaDeviceInfo) => string;
}) => {
  const side = useMenuSide();
  const options = [
    ...(withDefault ? [{ deviceId: "", label: "Default" }] : []),
    ...devices.map((d) => ({
      deviceId: keyOf ? keyOf(d) : d.deviceId,
      label: d.label || title,
    })),
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="camera-pro-device"
          aria-label={`Choose ${title.toLowerCase()}`}
          title={
            disabled ? "Can be changed once it stops recording" : undefined
          }
          disabled={disabled}
        >
          <MdExpandLess className="camera-pro-chevron" />
          {icon}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        className="w-80 max-w-[calc(100vw-1rem)] p-1"
      >
        <p className="px-3 py-2 text-xs font-medium text-secondary">{title}</p>
        {options.map((d) => (
          <PopoverMenuItem
            key={d.deviceId}
            label={d.label}
            icon={
              d.deviceId === value ? (
                <MdCheck />
              ) : (
                <span className="inline-block size-4" />
              )
            }
            onClick={() => onChange(d.deviceId)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
};

const Camera = ({ camera }: { camera: JoinedCamera }) => {
  const { sourceId, credential } = camera;
  const support = useSupport();
  const connection = useCameraConnection(credential);
  const { state, stale, removed, refresh } = connection;
  const { needsTap, startHere } = useCameraFollower({
    sourceId,
    credential,
    connection,
    support,
  });
  const isOn = !!state?.isEnabled && !removed;
  const isOff = (!!state && !isOn) || removed;
  useCameraPreview(!!support?.ok && isOn);
  const forget = useCallback(
    () => useCapturePrefs.getState().forget(sourceId),
    [sourceId],
  );

  // Removed before this page opened: opening it means use it, so add it back
  const heard = useRef(false);
  if (state) heard.current = true;
  useEffect(() => {
    if (removed && !heard.current) forget();
  }, [removed, forget]);

  useEffect(() => {
    if (isOff) captureEngine.closeCamera();
  }, [isOff]);

  // Space frees up as uploads finish, not only while recording
  useEffect(() => {
    const timer = setInterval(
      () => void captureEngine.refreshStorage(),
      30_000,
    );
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const list = window.matchMedia("(orientation: portrait)");
    const follow = () => void captureEngine.followOrientation().catch(() => {});
    list.addEventListener("change", follow);
    return () => list.removeEventListener("change", follow);
  }, []);

  const prefs = useCapturePrefs();
  const stream = useCaptureState((s) => s.stream);
  const streamError = useCaptureState((s) => s.streamError);
  const recording = useCaptureState((s) => s.recording);
  const lastStop = useCaptureState((s) => s.lastStop);
  const storage = useCaptureState((s) => s.storage);
  const online = useCaptureState((s) => s.online);
  const allUploads = useCaptureState((s) => s.uploads);
  const uploads = useMemo(
    () => allUploads.filter((t) => t.sourceId === sourceId),
    [allUploads, sourceId],
  );
  const devices = useDevices(stream);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("");

  // The project's name for this camera wins: someone may have renamed it there
  useEffect(() => {
    if (state?.label) setLabel(state.label);
  }, [state?.label]);

  // A callback, as the video moves when the layout switches
  const attachVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el && el.srcObject !== stream) el.srcObject = stream;
    },
    [stream],
  );

  const allowCamera = async () => {
    try {
      await captureEngine.requestPersistence();
      await captureEngine.openCamera();
    } catch {
      // The blocked-camera message shows below
    }
  };

  const savedLabel = useRef<string | null>(null);
  const saveLabel = async () => {
    const trimmed = label.trim();
    if (!trimmed || trimmed === (savedLabel.current ?? state?.label)) return;
    savedLabel.current = trimmed;
    try {
      await cameraApi.update(credential, { label: trimmed });
      refresh();
    } catch (err) {
      savedLabel.current = null;
      toast.error(errorMessage(err));
    }
  };

  const setOn = async (isEnabled: boolean) => {
    // Removed in the project: set it up again
    if (removed) {
      if (isEnabled) forget();
      return;
    }
    setBusy(true);
    try {
      if (!isEnabled && captureEngine.isRecording) {
        await captureEngine.stop("stopped");
      }
      await cameraApi.update(credential, { isEnabled });
      refresh();
    } catch (err) {
      if (!(err instanceof CaptureApiError && err.status === 401)) {
        toast.error(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const changeDevice = async (patch: {
    micId?: string;
    quality?: CaptureQuality;
  }) => {
    prefs.set(patch);
    if (!recording) await captureEngine.reopenCamera().catch(() => {});
  };

  const toUpload = uploads.reduce(
    (sum, t) =>
      sum +
      Math.max(0, t.sealedPieces - t.confirmedPieces) *
        (t.sealedPieces ? t.bytesRecorded / t.sealedPieces : 0),
    0,
  );
  const uploadError = uploads.find((t) => t.error)?.error;
  const free = storage ? storage.quota - storage.usage : null;
  const hoursLeft = free !== null ? free / bytesPerHour(prefs.quality) : null;
  // What the browser lets this site use, which may be less than the disk has
  const storageNote =
    free !== null && hoursLeft !== null
      ? `Storage: ${formatBytes(free)} free, about ${
          hoursLeft < 10
            ? Math.floor(hoursLeft * 10) / 10
            : Math.floor(hoursLeft)
        } hours of video`
      : null;
  const storageShort =
    free !== null && hoursLeft !== null
      ? `${formatBytes(free)} free, about ${
          hoursLeft < 10
            ? Math.floor(hoursLeft * 10) / 10
            : Math.floor(hoursLeft)
        } h`
      : "Checking…";
  const mics = devices.filter((d) => d.kind === "audioinput");
  const webcams = devices.filter((d) => d.kind === "videoinput");
  const webcamId = useWindowWebcam((s) => s.webcamId);
  const [confirmingOff, setConfirmingOff] = useState(false);

  const pressPower = () => {
    // One tap shouldn't cut a recording short
    if (recording && isOn) setConfirmingOff(true);
    else void setOn(!isOn);
  };

  const behind = useBehind(toUpload, !!recording, online);
  // The worker's reason is for the logs; people need what it means
  const uploadNote = uploadError
    ? /removed/.test(uploadError)
      ? "Can't upload: this camera was disconnected."
      : "Part of a recording couldn't upload."
    : behind
      ? online
        ? `${formatBytes(toUpload)} left to upload. Keep this page open.`
        : `${formatBytes(toUpload)} waiting for a connection.`
      : recording
        ? "Uploading as it records."
        : "Everything is uploaded.";

  const status = recording
    ? formatDuration(now - recording.startedLocalAt)
    : !state
      ? stale
        ? "Offline"
        : "Connecting…"
      : !isOn
        ? "Off"
        : state.take
          ? "Starting…"
          : "Ready";

  const detail = recording
    ? "Keep this page open to keep recording"
    : !state
      ? null
      : removed
        ? "It was disconnected from the project. Turn it on to connect again."
        : !isOn
          ? "It won't record until it's turned on."
          : state.nextStartsAt
            ? `Records when the project does. Next at ${formatWhen(state.nextStartsAt)}.`
            : "Records when the project does.";

  const view = (
    <>
      {stream && isOn ? (
        <video ref={attachVideo} autoPlay muted playsInline />
      ) : support?.ok && isOn ? (
        <Button onClick={() => void allowCamera()}>
          <MdVideocam />
          Allow camera
        </Button>
      ) : (
        <span className="camera-off">
          <MdVideocamOff className="size-8" />
          Camera off
        </span>
      )}
    </>
  );

  const notices = (
    <>
      {stale && state && (
        <Alert
          variant="warning"
          title="Can't reach the project"
          subtitle={
            recording
              ? "Recording carries on, and uploads once it's back."
              : "Trying again…"
          }
        />
      )}
      {support && !support.ok && (
        <Alert
          variant="warning"
          title="This device can't record"
          subtitle={support.problems.join(" ")}
        />
      )}
      {needsTap && isOn && (
        <Alert
          variant="info"
          title="The project is recording"
          action={
            <Button size="sm" onClick={() => void startHere()}>
              Start camera
            </Button>
          }
        />
      )}
      {lastStop && !recording && (
        <Alert variant="warning" title="Recording stopped on this device">
          {lastStop.message}
        </Alert>
      )}
      {streamError && (
        <Alert
          variant="destructive"
          title={streamError}
          action={
            <Button size="sm" onClick={() => void allowCamera()}>
              Try again
            </Button>
          }
        />
      )}
    </>
  );

  const menuSide = useMenuSide();
  const cardTitle = recording
    ? "Recording with the project"
    : !state
      ? stale
        ? "Can't reach the project"
        : "Connecting…"
      : removed
        ? "Disconnected from the project"
        : !isOn
          ? "This camera is off"
          : "Ready to record";

  // Phones show only this icon; tapping it shows the words
  const statusIcon = recording ? (
    <span className="camera-dot text-red-500" />
  ) : !state ? (
    <MdCloudOff />
  ) : removed ? (
    <MdLinkOff />
  ) : !isOn ? (
    <MdVideocamOff />
  ) : behind ? (
    <MdCloudUpload />
  ) : (
    <MdInfoOutline />
  );

  return (
    <div className="camera-pro">
      <header className="camera-pro-top">
        <span
          className={cn(
            "camera-pro-time",
            recording && "camera-pro-time--recording",
          )}
        >
          {recording && <span className="camera-dot" />}
          {status}
        </span>
        <span className="camera-pro-sep" />
        <span className="camera-pro-project">
          <span className="truncate">{state?.projectName ?? "Camera"}</span>
        </span>
        {storageNote && (
          <span
            className="camera-pro-room"
            title={`At ${prefs.quality}. Recordings are kept here until they've uploaded.`}
          >
            {storageNote}
          </span>
        )}
      </header>

      <main className="camera-pro-main">
        <div className="camera-pro-tile">
          {view}
          {recording && (
            <span className="camera-pro-chip">
              <span className="camera-dot" />
              {status}
            </span>
          )}
          {state?.label && (
            <span className="camera-pro-nametag">{state.label}</span>
          )}
        </div>
        <div className="camera-pro-cards">{notices}</div>
      </main>

      <footer className="camera-pro-bar">
        <div className="camera-pro-info">
          <p className="font-medium">{cardTitle}</p>
          {/* Always both lines, so the bar never changes height */}
          <p className="text-xs text-white/60" title={detail ?? undefined}>
            {detail ?? "\u00a0"}
          </p>
          <p className="text-xs text-white/60" title={uploadNote}>
            {uploadNote}
          </p>
        </div>
        <div className="camera-pro-controls">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="camera-pro-button camera-pro-status"
                aria-label={`Status: ${cardTitle}`}
              >
                {statusIcon}
              </button>
            </PopoverTrigger>
            <PopoverContent
              side={menuSide}
              hideCloseButton
              className="camera-status-card"
            >
              <div className="camera-status-head">
                <span
                  className={cn(
                    "camera-status-light",
                    recording && "camera-status-light--recording",
                    !state || removed || !isOn
                      ? "camera-status-light--idle"
                      : null,
                  )}
                />
                <div className="min-w-0">
                  <p className="font-medium">{cardTitle}</p>
                  <p className="truncate text-xs text-secondary">
                    {state?.projectName ?? "Camera"}
                    {recording &&
                      ` · ${formatDuration(now - recording.startedLocalAt)}`}
                  </p>
                </div>
              </div>
              {detail && <p className="text-xs text-secondary">{detail}</p>}
              <dl className="camera-status-rows">
                <dt>Upload</dt>
                <dd className={cn(uploadError && "text-fill-destructive")}>
                  {uploadNote}
                </dd>
                <dt>Storage</dt>
                <dd>{storageShort}</dd>
                <dt>Quality</dt>
                <dd>{prefs.quality}</dd>
              </dl>
            </PopoverContent>
          </Popover>
          <DeviceMenu
            icon={<MdMic />}
            title="Microphone"
            devices={mics}
            value={prefs.micId ?? ""}
            withDefault
            disabled={!!recording}
            onChange={(micId) => void changeDevice({ micId })}
          />
          <DeviceMenu
            icon={<MdVideocam />}
            title="Camera"
            devices={webcams}
            value={webcamId ?? ""}
            disabled={!!recording}
            onChange={switchWebcam}
            keyOf={(d) => webcamKey(d, webcams)}
          />
          {/* Closing it removes the field before it can blur */}
          <Popover onOpenChange={(open) => !open && void saveLabel()}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="camera-pro-button"
                aria-label="More settings"
              >
                <MdMoreVert />
              </button>
            </PopoverTrigger>
            <PopoverContent
              side={menuSide}
              className="camera-fields w-80 max-w-[calc(100vw-1rem)]"
            >
              <Label htmlFor="camera-label">Name</Label>
              <Input
                id="camera-label"
                value={label}
                maxLength={100}
                disabled={!state || removed}
                onChange={(e) => setLabel(e.target.value)}
                onBlur={() => void saveLabel()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void saveLabel();
                }}
                placeholder="Balcony"
              />
              <Label htmlFor="camera-quality">Quality</Label>
              <select
                id="camera-quality"
                className="camera-select"
                value={prefs.quality}
                disabled={!!recording}
                onChange={(e) =>
                  void changeDevice({
                    quality: e.target.value as CaptureQuality,
                  })
                }
              >
                <option value="1080p">1080p (about 2 GB an hour)</option>
                <option value="720p">720p (about 1.2 GB an hour)</option>
              </select>
              {storageNote && (
                <p className="text-xs text-secondary">
                  {storageNote}.
                  {storage &&
                    !storage.persisted &&
                    " The browser may clear recordings that haven't uploaded if space runs low."}
                </p>
              )}
            </PopoverContent>
          </Popover>
          <Popover
            open={confirmingOff}
            onOpenChange={(open) =>
              open ? pressPower() : setConfirmingOff(false)
            }
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  "camera-pro-power",
                  isOn && "camera-pro-power--on",
                )}
                aria-pressed={isOn}
                aria-label={isOn ? "Turn off" : "Turn on"}
                disabled={busy || !state}
              >
                <MdPowerSettingsNew className="size-5" />
                <span className="camera-pro-power-label">
                  {isOn ? "Turn off" : "Turn on"}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              side={menuSide}
              align="end"
              hideArrow
              hideCloseButton
              className="camera-confirm"
            >
              <p className="font-medium">Stop recording here?</p>
              <p className="text-xs text-white/60">
                The project keeps recording. Turn it on again to rejoin.
              </p>
              <div className="camera-confirm-actions">
                <button
                  type="button"
                  className="camera-confirm-keep"
                  onClick={() => setConfirmingOff(false)}
                >
                  Keep recording
                </button>
                <button
                  type="button"
                  className="camera-confirm-stop"
                  onClick={() => {
                    setConfirmingOff(false);
                    void setOn(false);
                  }}
                >
                  Turn off
                </button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </footer>
    </div>
  );
};
