import { useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

const useSavedVolume = create<{
  volume: number;
  setVolume: (volume: number) => void;
}>()(
  persist(
    (set) => ({
      volume: 1,
      setVolume: (volume) => set({ volume: Math.min(1, Math.max(0, volume)) }),
    }),
    { name: "top-recording-sound" },
  ),
);

export const useVolume = () => {
  const { volume, setVolume } = useSavedVolume();
  // Not saved: a muted recording shouldn't open muted next time
  const [muted, setMuted] = useState(false);
  return { volume, muted, setVolume, setMuted, level: muted ? 0 : volume };
};

export type Volume = ReturnType<typeof useVolume>;
