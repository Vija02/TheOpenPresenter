import { usePluginMetaData } from "@repo/shared";
import { useEffect, useState } from "react";

import { captureStore } from "../../contexts/capture";
import {
  CaptureTakeRow,
  isRecording,
  takeEnd,
  useProjectCapture,
} from "./useProjectCapture";

/** Planned recordings start and stop on their own: wake up when one does */
const useNowAtChanges = (takes: CaptureTakeRow[]) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const next = takes
      .flatMap((t) => [t.startedAt, takeEnd(t)])
      .map((at) => (at ? new Date(at).getTime() : Infinity))
      .filter((at) => at > now)
      .sort((a, b) => a - b)[0];
    if (next === undefined || next === Infinity) return;
    // Timers can't wait longer than about 24 days
    const wait = Math.min(next - Date.now() + 50, 2 ** 31 - 1);
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [takes, now]);
  return now;
};

/** Keeps one copy of the project's recordings, for the buttons and window */
export const CaptureHost = () => {
  const { projectId, experimentalFeaturesEnabled, isPublicAccess } =
    usePluginMetaData();
  const enabled = !isPublicAccess && !!projectId;
  const capture = useProjectCapture(projectId, enabled);

  const all = [...capture.scheduled, ...capture.takes];
  const now = useNowAtChanges(all);
  const runningTake = all.find((t) => isRecording(t, now)) ?? null;

  useEffect(() => {
    captureStore.setState({
      ...capture,
      enabled,
      inputsEnabled: enabled && experimentalFeaturesEnabled,
      runningTake,
    });
  });

  return null;
};
