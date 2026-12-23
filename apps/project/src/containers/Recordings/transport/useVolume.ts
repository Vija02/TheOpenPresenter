import { useMediaQuery } from "@repo/ui";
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
  // Without a mouse, how loud is up to the device's own buttons
  const fixed = !useMediaQuery("(any-pointer: fine)");
  const loudness = fixed ? 1 : volume;
  return {
    volume: loudness,
    muted,
    setVolume,
    setMuted,
    level: muted ? 0 : loudness,
    fixed,
  };
};

export type Volume = ReturnType<typeof useVolume>;
