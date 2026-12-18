import { createStore, useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";

import type {
  CaptureTakeRow,
  ProjectCapture,
} from "../containers/Capture/useProjectCapture";

export type CaptureState = ProjectCapture & {
  enabled: boolean;
  runningTake: CaptureTakeRow | null;
};

/** Filled in by CaptureHost */
export const captureStore = createStore<CaptureState>(() => ({
  enabled: false,
  runningTake: null,
  takes: [],
  cameras: [],
  audioSources: [],
  scheduled: [],
  autoSkipped: false,
  auto: null,
  recordingCategory: null,
  stale: false,
  refetch: () => {},
}));

export const useCapture = <T>(select: (state: CaptureState) => T) =>
  useStore(captureStore, useShallow(select));
