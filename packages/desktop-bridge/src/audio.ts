import { electronBridge } from "./host";
import type {
  AudioChannel,
  AudioDevice,
  AudioMonitorEvent,
  AudioSetup,
  ProjectAudioRecording,
} from "./types";

/** Audio interfaces with all their channels. Studio only. */

const bridge = () => {
  const audio = electronBridge()?.audio;
  if (!audio) throw new Error("Only Studio can use audio devices.");
  return audio;
};

/** Electron prefixes errors with "Error invoking remote method '<channel>': Error:" */
export const withoutIpcPrefix = (err: unknown): Error => {
  const text = err instanceof Error ? err.message : String(err);
  const match = text.match(
    /^Error invoking remote method '[^']+':\s*(?:[\w.]*Error:\s*)?(.*)$/s,
  );
  return match
    ? new Error(match[1])
    : err instanceof Error
      ? err
      : new Error(text);
};

const call = <T>(fn: () => Promise<T>): Promise<T> =>
  fn().catch((err) => {
    throw withoutIpcPrefix(err);
  });

/** False in a browser and in a Studio from before it could */
export const canRecordAudio = (): boolean => !!electronBridge()?.audio;

export const listAudioDevices = async (): Promise<AudioDevice[]> =>
  call(() => bridge().devices());

/** How each device was set up last, here or in Studio's settings */
export const getAudioSetups = async (): Promise<AudioSetup[]> =>
  call(() => bridge().setups());

/** False in a Studio from before it could */
export const canFollowProjectAudio = (): boolean =>
  !!electronBridge()?.audio?.setProjectRecording;

export const getProjectAudioRecording = async (
  projectId: string,
): Promise<ProjectAudioRecording | null> =>
  call(() => bridge().projectRecording!(projectId));

/** Until it's stopped with null, or Studio quits */
export const setProjectAudioRecording = async (
  projectId: string,
  projectName: string,
  device: { id: string; name: string; channels: AudioChannel[] } | null,
): Promise<void> =>
  call(() => bridge().setProjectRecording!({ projectId, projectName, device }));

/** Returns a stop function */
export const watchAutoRecording = (onChange: () => void): (() => void) =>
  electronBridge()?.on("autoRecord:changed", onChange) ?? (() => {});

/** One at a time per page. Returns a stop function. */
export const monitorAudio = (
  deviceId: string,
  onEvent: (event: AudioMonitorEvent) => void,
  onError: (error: Error) => void,
): (() => void) => {
  const audio = bridge();
  const stopListening = electronBridge()!.on("audio:monitor", (event) =>
    onEvent(event as AudioMonitorEvent),
  );
  call(() => audio.startMonitor(deviceId)).catch(onError);
  return () => {
    stopListening();
    void audio.stopMonitor();
  };
};
