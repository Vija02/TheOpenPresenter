import {
  useCreateCaptureInviteMutation,
  useRemoveCaptureSourceMutation,
  useRenameCaptureSourceMutation,
  useSetCaptureSourceEnabledMutation,
} from "@repo/graphql";
import { cameraJoinPath, cameraProjectPath } from "@repo/lib";
import { usePluginMetaData } from "@repo/shared";
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Popover,
  PopoverContent,
  PopoverMenuItem,
  PopoverTrigger,
  Switch,
  useNow,
} from "@repo/ui";
import { useEffect, useState } from "react";
import {
  MdContentCopy,
  MdLinkOff,
  MdMic,
  MdMoreVert,
  MdPhoneIphone,
  MdVideocam,
} from "react-icons/md";
import QRCode from "react-qr-code";
import { toast } from "react-toastify";
import { useSearch } from "wouter";

import { useCapture } from "../../contexts/capture";
import { useShareOrigin } from "../Sidebar/PresentButton/renderUrl";
import { errorMessage, useAction } from "./actions";
import { type ProjectAudio, audioStatusText } from "./useProjectAudio";
import type { CaptureCameraRow, CaptureTakeRow } from "./useProjectCapture";

/** A camera page checks in every few seconds while it's open */
const ONLINE_MS = 45_000;

const formatBytes = (bytes: number) => {
  if (bytes < 1024 * 1024) return "under 1 MB";
  if (bytes < 1024 * 1024 * 1024)
    return `${Math.round(bytes / 1024 / 1024)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
};

const cameraStatus = (
  camera: CaptureCameraRow,
  runningTake: CaptureTakeRow | null,
  now: number,
) => {
  const online =
    !!camera.lastSeenAt &&
    now - new Date(camera.lastSeenAt).getTime() < ONLINE_MS;
  const track = camera.latestTrack;
  const left = Number(track?.bytesToUpload ?? 0);
  switch (track?.uploadStatus) {
    case "recording":
      if (track.takeId === runningTake?.id) {
        return online
          ? { text: "Recording", live: true }
          : {
              text: "Lost connection. It keeps recording and uploads once it's back.",
            };
      }
      if (!online)
        return { text: "Didn't finish uploading. Open it again to finish." };
      break;
    case "uploading":
      return {
        text: online
          ? `Uploading, ${formatBytes(left)} left`
          : `Waiting to upload ${formatBytes(left)}. Open it again to finish.`,
      };
    case "processing":
      return { text: "Saving the video" };
    case "failed":
      if (camera.isEnabled) return { text: "Couldn't save the last video" };
  }
  if (!camera.isEnabled) return { text: "Off" };
  if (!online)
    return { text: "Not open. Open the camera page on it to use it." };
  return { text: runningTake ? "Starting…" : "Ready" };
};

/** Audio devices don't check in: their computer records without a page open */
const audioStatus = (
  source: CaptureCameraRow,
  runningTake: CaptureTakeRow | null,
) => {
  const track = source.latestTrack;
  const left = Number(track?.bytesToUpload ?? 0);
  switch (track?.uploadStatus) {
    case "recording":
      if (track.takeId === runningTake?.id) {
        return { text: "Recording", live: true };
      }
      break;
    case "uploading":
      return { text: `Uploading, ${formatBytes(left)} left` };
    case "processing":
      return { text: "Saving the audio" };
    case "failed":
      if (source.isEnabled) return { text: "Couldn't save the last audio" };
  }
  if (!source.isEnabled) return { text: "Off" };
  return { text: "Records on its computer when the project does" };
};

/** Cameras and audio devices connected to the project, as rows of the Inputs list */
export const SourceRows = ({
  audio,
  onChangeAudio,
}: {
  audio: ProjectAudio;
  onChangeAudio: () => void;
}) => {
  const { cameras, audioSources, runningTake, refetch } = useCapture((s) => ({
    cameras: s.cameras,
    audioSources: s.audioSources,
    runningTake: s.runningTake,
    refetch: s.refetch,
  }));
  const { busy, run } = useAction();
  const now = useNow(5000);
  const [renaming, setRenaming] = useState<CaptureCameraRow | null>(null);
  const [disconnecting, setDisconnecting] = useState<CaptureCameraRow | null>(
    null,
  );
  const [, removeCaptureSource] = useRemoveCaptureSourceMutation();
  const [, setCaptureSourceEnabled] = useSetCaptureSourceEnabledMutation();
  const local = audio.recording;
  const rows = [
    ...cameras.map((source) => ({ source, kind: "camera" as const })),
    ...audioSources.map((source) => ({ source, kind: "audio" as const })),
  ];

  // Check-ins and upload progress don't notify, so look again now and then
  useEffect(() => {
    if (rows.length === 0) return;
    const timer = setInterval(refetch, 10_000);
    return () => clearInterval(timer);
  }, [rows.length, refetch]);

  return (
    <>
      {rows.map(({ source, kind }) => {
        // This computer's: it's started and stopped here
        const mine =
          kind === "audio" && local?.sourceId === source.id ? local : null;
        const status = mine
          ? {
              text: audioStatusText(mine),
              live: mine.status?.state === "recording",
            }
          : kind === "camera"
            ? cameraStatus(source, runningTake, now)
            : audioStatus(source, runningTake);
        const Icon = kind === "camera" ? MdVideocam : MdMic;
        return (
          <li key={source.id} className="rt--capture-take">
            <div className="rt--capture-camera">
              <Icon className="rt--capture-camera-icon" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{source.label}</p>
                <p className="flex items-center gap-1.5 text-xs text-secondary">
                  {status.live && <span className="rt--capture-dot" />}
                  {status.text}
                </p>
              </div>
            </div>
            <span className="rt--capture-choices">
              {mine ? (
                <>
                  <Button variant="outline" size="xs" onClick={onChangeAudio}>
                    Change
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={audio.busy}
                    onClick={() => audio.set(null)}
                  >
                    Stop
                  </Button>
                </>
              ) : (
                <Switch
                  checked={source.isEnabled}
                  disabled={!!busy}
                  onCheckedChange={(isEnabled) =>
                    void run("toggle", () =>
                      setCaptureSourceEnabled({
                        sourceId: source.id,
                        isEnabled,
                      }),
                    )
                  }
                  aria-label={`Record with ${source.label}`}
                  title={source.isEnabled ? "Turn off" : "Turn on"}
                />
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="rt--capture-header-button"
                    disabled={!!busy}
                    aria-label={`More for ${source.label}`}
                    title="More"
                  >
                    <MdMoreVert />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  hideArrow
                  hideCloseButton
                  className="w-56 p-1"
                >
                  <PopoverMenuItem
                    label="Rename"
                    onClick={() => setRenaming(source)}
                  />
                  <PopoverMenuItem
                    label="Disconnect"
                    description={
                      kind === "camera"
                        ? "To use it again, press Camera"
                        : "Its computer adds it again if it still records this project"
                    }
                    onClick={() => setDisconnecting(source)}
                  />
                </PopoverContent>
              </Popover>
            </span>
          </li>
        );
      })}
      <RenameDialog camera={renaming} onClose={() => setRenaming(null)} />
      <DisconnectDialog
        camera={disconnecting}
        onClose={() => setDisconnecting(null)}
        onConfirm={(source) =>
          void run("remove", async () => {
            // Or it adds itself again when the project records
            if (local?.sourceId === source.id) await audio.start(null);
            await removeCaptureSource({ sourceId: source.id });
            setDisconnecting(null);
          })
        }
        busy={busy === "remove"}
      />
    </>
  );
};

const DisconnectDialog = ({
  camera,
  onClose,
  onConfirm,
  busy,
}: {
  camera: CaptureCameraRow | null;
  onClose: () => void;
  onConfirm: (camera: CaptureCameraRow) => void;
  busy: boolean;
}) => {
  const unsent =
    camera?.latestTrack?.uploadStatus === "recording" ||
    camera?.latestTrack?.uploadStatus === "uploading";
  return (
    <Dialog open={!!camera} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Disconnect {camera?.label}?</DialogTitle>
          <DialogDescription>
            {unsent
              ? "It's still recording or uploading. The rest only arrives if you connect it again within a week."
              : "It stops recording with this project. Its recordings are kept."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            isLoading={busy}
            onClick={() => camera && onConfirm(camera)}
          >
            <MdLinkOff />
            Disconnect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const ConnectDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { projectId } = usePluginMetaData();
  const search = useSearch();
  const origin = useShareOrigin();
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [, createCaptureInvite] = useCreateCaptureInviteMutation();

  // A fresh code each time it opens; each one works for a day
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCode(null);
    setFailed(null);
    createCaptureInvite({ projectId })
      .then((result) => {
        if (cancelled) return;
        const next = result?.createCaptureInvite?.string;
        if (next) setCode(next);
        else setFailed("Couldn't make a code. Try again.");
      })
      .catch((err) => {
        if (!cancelled) setFailed(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open, projectId, createCaptureInvite]);

  // Keeps the search params: they carry the proxy settings
  const path = code
    ? cameraJoinPath(code).replace("#", search ? `?${search}#` : "#")
    : null;
  const url = path ? origin + path : null;
  const secure =
    origin.startsWith("https:") ||
    /^http:\/\/(localhost|127\.0\.0\.1)/.test(origin);

  // Logged in here, so the page can set this computer up without the code
  const openHere = () => {
    const path = cameraProjectPath(projectId) + (search ? `&${search}` : "");
    const opened = window.open(
      path,
      `top-camera-${projectId}`,
      "popup,width=520,height=880",
    );
    if (!opened) toast.error("Your browser blocked the window. Allow pop-ups.");
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Connect a camera</DialogTitle>
          <DialogDescription>
            It records video whenever this project records.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="pb-6">
          <div className="rt--capture-add">
            <button
              type="button"
              className="rt--capture-connect-option"
              onClick={openHere}
            >
              <MdVideocam className="rt--capture-connect-icon" />
              <span>
                <span className="block text-sm font-medium">This computer</span>
                <span className="block text-xs text-secondary">
                  Opens its camera in a new window
                </span>
              </span>
            </button>
            <div className="rt--capture-connect-phone">
              <div className="flex items-center gap-2">
                <MdPhoneIphone className="rt--capture-connect-icon" />
                <span>
                  <span className="block text-sm font-medium">A phone</span>
                  <span className="block text-xs text-secondary">
                    Scan with its camera. No account needed.
                  </span>
                </span>
              </div>
              {failed ? (
                <Alert variant="destructive" title={failed} />
              ) : (
                <div className="rt--capture-qr">
                  {url ? (
                    <QRCode className="h-auto w-full max-w-full" value={url} />
                  ) : (
                    <div className="aspect-square w-full" />
                  )}
                </div>
              )}
              {!secure && (
                <Alert
                  variant="warning"
                  title="Phones may not be able to use their camera"
                  subtitle="Browsers only allow the camera on a secure (https) address. If it doesn't work, open this project from the cloud and connect the phone there."
                />
              )}
              <p className="text-xs text-secondary">
                The code works for a day. Keep the phone on a stand, plugged in,
                with the page open.
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={!url}
                onClick={copy}
              >
                <MdContentCopy />
                Copy link
              </Button>
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const RenameDialog = ({
  camera,
  onClose,
}: {
  camera: CaptureCameraRow | null;
  onClose: () => void;
}) => {
  const [label, setLabel] = useState("");
  const { busy, run } = useAction();
  const [, renameCaptureSource] = useRenameCaptureSourceMutation();

  useEffect(() => {
    if (camera) setLabel(camera.label);
  }, [camera]);

  const save = () =>
    void run("rename", async () => {
      if (!camera) return;
      await renameCaptureSource({ sourceId: camera.id, label: label.trim() });
      onClose();
    });

  return (
    <Dialog open={!!camera} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Rename {camera?.label}</DialogTitle>
        </DialogHeader>
        <DialogBody className="pb-6">
          <form
            className="rt--capture-stop-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Input
              value={label}
              maxLength={100}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Balcony"
              aria-label="Name"
              autoFocus
            />
            <div className="rt--capture-schedule-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!label.trim()}
                isLoading={busy === "rename"}
              >
                Save
              </Button>
            </div>
          </form>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
};
