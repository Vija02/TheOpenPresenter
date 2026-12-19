import {
  type AudioChannel,
  type ProjectAudioRecording,
  canFollowProjectAudio,
  canRecordAudio,
  getProjectAudioRecording,
  setProjectAudioRecording,
  watchAutoRecording,
} from "@repo/desktop-bridge";
import { projectTitle } from "@repo/lib";
import { usePluginMetaData } from "@repo/shared";
import { useCallback, useEffect, useState } from "react";

import { errorMessage } from "./actions";

export type StartWith = { id: string; name: string; channels: AudioChannel[] };

export const useProjectAudio = () => {
  const { projectId, projectSlug, project } = usePluginMetaData();
  const supported = canRecordAudio() && canFollowProjectAudio() && !!projectId;
  const [recording, setRecording] = useState<ProjectAudioRecording | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!supported) return;
    getProjectAudioRecording(projectId).then(setRecording, (err) =>
      setError(errorMessage(err)),
    );
  }, [supported, projectId]);
  useEffect(() => {
    load();
    return supported ? watchAutoRecording(load) : undefined;
  }, [load, supported]);

  const set = async (device: StartWith | null) => {
    setBusy(true);
    setError(null);
    try {
      await setProjectAudioRecording(
        projectId,
        project ? projectTitle(project) : projectSlug,
        device,
      );
      load();
    } catch (err) {
      setError(errorMessage(err));
      throw err;
    } finally {
      setBusy(false);
    }
  };
  return {
    supported,
    recording,
    busy,
    error,
    set: (device: StartWith | null) => set(device).catch(() => {}),
    start: set,
  };
};

export type ProjectAudio = ReturnType<typeof useProjectAudio>;

export const audioStatusText = (recording: ProjectAudioRecording) => {
  const tracks = recording.channels.filter((c) => c.record).length;
  const status = recording.status;
  if (!status) {
    return `${tracks} track${tracks === 1 ? "" : "s"}. Records when the project does`;
  }
  if (status.state === "recording") {
    return status.message ? `Recording. ${status.message}` : "Recording";
  }
  if (status.state === "starting") return "Starting…";
  return status.message ?? "Couldn't record";
};
