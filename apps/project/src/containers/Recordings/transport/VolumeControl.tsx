import { MdVolumeOff, MdVolumeUp } from "react-icons/md";

import type { Volume } from "./useVolume";

export const VolumeControl = ({
  name,
  volume: { level, muted, setVolume, setMuted, fixed },
  opens = "up",
  className,
}: {
  /** Names the controls, eg. "Camera" gives "Camera sound" */
  name: string;
  volume: Volume;
  /** Away from any edge that would cut the slider off */
  opens?: "up" | "down";
  className?: string;
}) => (
  <div className={`group relative ${className ?? ""}`}>
    <button
      type="button"
      className="flex cursor-pointer p-1 text-secondary hover:text-primary"
      title={muted ? "Turn sound on" : "Turn sound off"}
      aria-label={`${name} sound`}
      aria-pressed={!muted}
      onClick={() => setMuted(!muted)}
    >
      {level === 0 ? (
        <MdVolumeOff className="size-5" />
      ) : (
        <MdVolumeUp className="size-5" />
      )}
    </button>
    {!fixed && (
      <>
        {/* Padding, not margin, bridges the gap so the pointer can reach it */}
        <div
          className={`pointer-events-none invisible absolute left-1/2 z-20 -translate-x-1/2 opacity-0 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100 ${
            opens === "up" ? "bottom-full pb-1" : "top-full pt-1"
          }`}
        >
          <div className="flex rounded-sm border border-stroke bg-white px-1.5 py-2 shadow-md">
            <input
              type="range"
              aria-label={`${name} volume`}
              className="h-24 w-4 cursor-pointer accent-blue-500 [direction:rtl] [writing-mode:vertical-lr]"
              min={0}
              max={1}
              step={0.05}
              value={level}
              onChange={(e) => {
                setVolume(Number(e.target.value));
                setMuted(false);
              }}
            />
          </div>
        </div>
      </>
    )}
  </div>
);
