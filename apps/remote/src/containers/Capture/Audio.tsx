import {
  type AudioChannel,
  type AudioDevice,
  type AudioSetup,
  type ProjectAudioRecording,
  getAudioSetups,
  listAudioDevices,
  monitorAudio,
} from "@repo/desktop-bridge";
import {
  Alert,
  AudioChannels,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Select,
  channelsFor,
  recordedCount,
  useAudioLevels,
} from "@repo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { MdMic, MdRefresh } from "react-icons/md";

import { errorMessage } from "./actions";
import {
  type ProjectAudio,
  type StartWith,
  audioStatusText,
} from "./useProjectAudio";

export const AudioRow = ({
  audio,
  onChange,
}: {
  audio: ProjectAudio;
  onChange: () => void;
}) => {
  const current = audio.recording;
  if (!current) return null;
  return (
    <li className="rt--capture-take">
      <div className="rt--capture-camera">
        <MdMic className="rt--capture-camera-icon" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{current.deviceName}</p>
          <p className="flex items-center gap-1.5 text-xs text-secondary">
            {current.status?.state === "recording" && (
              <span className="rt--capture-dot" />
            )}
            {audioStatusText(current)}
          </p>
        </div>
      </div>
      <span className="rt--capture-choices">
        <Button variant="outline" size="xs" onClick={onChange}>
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
      </span>
    </li>
  );
};

export const AudioDialog = ({
  audio,
  open,
  onOpenChange,
}: {
  audio: ProjectAudio;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="2xl">
      {open && (
        <AudioSetupForm
          current={audio.recording}
          starting={!audio.recording}
          onClose={() => onOpenChange(false)}
          onSave={audio.start}
        />
      )}
    </DialogContent>
  </Dialog>
);

const setupOf = (device: AudioDevice, setups: AudioSetup[]) =>
  setups.find((s) => s.deviceId === device.id && s.deviceName === device.name);

const AudioSetupForm = ({
  current,
  starting,
  onClose,
  onSave,
}: {
  current: ProjectAudioRecording | null;
  starting: boolean;
  onClose: () => void;
  onSave: (device: StartWith) => Promise<void>;
}) => {
  const [setups, setSetups] = useState<AudioSetup[] | null>(null);
  const [devices, setDevices] = useState<AudioDevice[] | null>(null);
  const [device, setDevice] = useState<AudioDevice | null>(null);
  const [channels, setChannels] = useState<AudioChannel[]>([]);
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { levels, problem, allSilent } = useAudioLevels(
    device?.id ?? null,
    monitorAudio,
  );

  const choose = useCallback(
    (next: AudioDevice) => {
      setDevice(next);
      setChannels(
        channelsFor(next.channels, setupOf(next, setups ?? [])?.channels),
      );
    },
    [setups],
  );

  const look = useCallback(async () => {
    setLooking(true);
    setError(null);
    try {
      const found = await listAudioDevices();
      setDevices(found);
      return found;
    } catch (err) {
      setError(errorMessage(err));
      return [];
    } finally {
      setLooking(false);
    }
  }, []);

  // This one first, then how each device was set up last
  useEffect(() => {
    getAudioSetups().then(
      (known) =>
        setSetups(
          current
            ? [
                {
                  deviceId: current.deviceId,
                  deviceName: current.deviceName,
                  channels: current.channels,
                },
                ...known,
              ]
            : known,
        ),
      () => setSetups([]),
    );
  }, [current]);

  // Only one that was used before: opening any other would listen to a
  // microphone nobody chose
  const started = useRef(false);
  useEffect(() => {
    if (started.current || setups === null) return;
    started.current = true;
    void look().then((found) => {
      const last = found.find((d) => setups[0] && setupOf(d, [setups[0]]));
      if (last) choose(last);
    });
  }, [look, choose, setups]);

  const save = async () => {
    if (!device) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ id: device.id, name: device.name, channels });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  const chosen = recordedCount(channels);
  const sameName = (d: AudioDevice) =>
    (devices ?? []).filter((o) => o.name === d.name).length > 1;
  const options = (devices ?? []).map((d) => ({
    value: d.id,
    label: `${d.name} (${d.channels} channel${d.channels === 1 ? "" : "s"}${sameName(d) ? `, ${d.system}` : ""})`,
  }));

  return (
    <>
      <DialogHeader>
        <DialogTitle>Audio</DialogTitle>
        <DialogDescription>
          Choose a device and which of its channels to record. It records
          whenever this project does, until you stop it or Studio quits.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="pb-6">
        <div className="rt--audio-device">
          <div className="min-w-0 flex-1">
            <Select
              aria-label="Audio device"
              placeholder={
                devices === null && looking
                  ? "Looking for devices…"
                  : "Choose a device"
              }
              options={options}
              value={options.find((o) => o.value === device?.id) ?? null}
              onChange={(option) => {
                const next = devices?.find((d) => d.id === option?.value);
                if (next) choose(next);
              }}
            />
          </div>
          <Button
            variant="outline"
            onClick={() => void look()}
            disabled={looking}
            aria-label="Look for devices again"
            title="Look for devices again"
          >
            <MdRefresh className={looking ? "animate-spin" : undefined} />
          </Button>
        </div>
        {error && <Alert variant="destructive" title={error} />}
        {devices?.length === 0 && !error && (
          <Alert
            variant="warning"
            title="No audio devices found"
            subtitle="Plug in the mixer's USB cable, install its driver if it needs one, then look again."
          />
        )}
        {device && (
          <AudioChannels
            channels={channels}
            onChange={setChannels}
            levels={levels}
            problem={problem}
            allSilent={allSilent}
          />
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => void save()}
          isLoading={saving}
          disabled={!device || chosen === 0}
        >
          {starting ? "Start" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
};
