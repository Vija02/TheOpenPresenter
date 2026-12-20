import { useCallback, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

type VolumeKey = "camera" | "replay" | "audio";

const useVolumes = create<{
  levels: Partial<Record<VolumeKey, number>>;
  set: (key: VolumeKey, level: number) => void;
}>()(
  persist(
    (set) => ({
      levels: {},
      set: (key, level) =>
        set((state) => ({
          levels: { ...state.levels, [key]: Math.min(1, Math.max(0, level)) },
        })),
    }),
    { name: "top-recording-volume" },
  ),
);

export const useVolume = (key: VolumeKey) => {
  const volume = useVolumes((s) => s.levels[key] ?? 1);
  const setLevel = useVolumes((s) => s.set);
  const setVolume = useCallback(
    (level: number) => setLevel(key, level),
    [setLevel, key],
  );
  // Not saved: a muted replay shouldn't open muted next time
  const [muted, setMuted] = useState(false);
  return { volume, muted, setVolume, setMuted, level: muted ? 0 : volume };
};

export type Volume = ReturnType<typeof useVolume>;
