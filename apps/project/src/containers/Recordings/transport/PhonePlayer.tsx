import { formatDuration } from "@repo/lib";
import { Switch } from "@repo/ui";
import { useEffect, useState } from "react";
import {
  MdForward10,
  MdReplay10,
  MdSkipNext,
  MdSkipPrevious,
  MdVolumeOff,
} from "react-icons/md";
import { PiPauseFill, PiPlayFill } from "react-icons/pi";

import { formatTimeOfDay } from "../format";
import { type Moment, momentAt } from "../moments/moments";
import type { Range } from "../timeline/timelineView";
import { IconButton } from "./IconButton";
import { Scrubber } from "./Scrubber";
import { SPEEDS, selectClass } from "./Transport";
import { VolumeControl } from "./VolumeControl";
import type { Playback } from "./usePlayback";
import type { Volume } from "./useVolume";

/** A jump that takes longer than this has likely failed */
const LANDS_WITHIN_MS = 3_000;
const LANDED_MS = 2_000;

export const PhonePlayer = ({
  ready,
  failed,
  position,
  playing,
  playback,
  whole,
  moments,
  sound,
  onSeek,
}: {
  ready: boolean;
  failed: boolean;
  position: number | null;
  playing: boolean;
  playback: Playback;
  whole: Range;
  moments: Moment[];
  sound: Volume;
  onSeek: (at: number) => void;
}) => {
  const { previous, next, speed, skip } = playback;
  const [dragAt, setDragAt] = useState<number | null>(null);
  /** Where it's jumping to: the replay takes a moment to get there */
  const [landingAt, setLandingAt] = useState<number | null>(null);
  if (
    landingAt !== null &&
    position !== null &&
    Math.abs(position - landingAt) < LANDED_MS
  )
    setLandingAt(null);
  useEffect(() => {
    if (landingAt === null) return;
    const timer = setTimeout(() => setLandingAt(null), LANDS_WITHIN_MS);
    return () => clearTimeout(timer);
  }, [landingAt]);
  const seek = (to: number) => {
    const inside = Math.min(whole.to, Math.max(whole.from, to));
    setLandingAt(inside);
    onSeek(inside);
  };
  const at = landingAt ?? position ?? whole.from;
  const shown = dragAt ?? at;
  const status = failed ? "Couldn't load" : ready ? null : "Loading…";
  return (
    <div className="border-t border-stroke px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5">
      <div className="flex h-7 items-center gap-3">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">
          {status ??
            moments[momentAt(moments, shown)]?.title ??
            "Nothing shown"}
        </p>
        {playback.canSkip && (
          <label className="flex shrink-0 items-center gap-2 text-xs text-secondary">
            Skip quiet parts
            <Switch checked={skip} onCheckedChange={playback.setSkip} />
          </label>
        )}
        {!sound.fixed && <VolumeControl name="Recording" volume={sound} />}
        {/* A phone may only allow sound once tapped */}
        {ready && sound.fixed && sound.muted && (
          <button
            type="button"
            className="flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-gray-900 px-2.5 text-xs font-medium text-white"
            onClick={() => sound.setMuted(false)}
          >
            <MdVolumeOff className="size-4" />
            Sound is off
          </button>
        )}
        <select
          aria-label="Speed"
          className={`${selectClass} shrink-0`}
          value={speed}
          onChange={(e) => playback.setSpeed(Number(e.target.value))}
        >
          {SPEEDS.map((value) => (
            <option key={value} value={value}>
              {value}×
            </option>
          ))}
        </select>
      </div>
      <Scrubber
        whole={whole}
        moments={moments}
        position={shown}
        disabled={!ready}
        onDrag={setDragAt}
        onSeek={seek}
      />
      <div className="-mt-1 grid grid-cols-3 text-[11px] tabular-nums text-secondary">
        <span>{formatDuration(shown - whole.from)}</span>
        <span className="text-center" title="Time of day">
          {dragAt !== null && formatTimeOfDay(dragAt)}
        </span>
        <span className="text-right">
          {formatDuration(whole.to - whole.from)}
        </span>
      </div>
      <div className="mx-auto mt-1 grid max-w-sm grid-cols-5 items-center justify-items-center">
        <IconButton
          title="Previous moment"
          disabled={!previous}
          onClick={() => previous && seek(previous.at)}
        >
          <MdSkipPrevious className="size-7" />
        </IconButton>
        <IconButton
          title="Back 10 seconds"
          disabled={!ready}
          onClick={() => seek(at - 10_000)}
        >
          <MdReplay10 className="size-6" />
        </IconButton>
        <IconButton
          primary
          title={playing ? "Pause" : "Play"}
          disabled={!ready}
          className="size-12 rounded-full min-[360px]:size-14"
          onClick={playback.toggle}
        >
          {playing ? (
            <PiPauseFill className="size-6" />
          ) : (
            <PiPlayFill className="size-6" />
          )}
        </IconButton>
        <IconButton
          title="Forward 10 seconds"
          disabled={!ready}
          onClick={() => seek(at + 10_000)}
        >
          <MdForward10 className="size-6" />
        </IconButton>
        <IconButton
          title="Next moment"
          disabled={!next}
          onClick={() => next && seek(next.at)}
        >
          <MdSkipNext className="size-7" />
        </IconButton>
      </div>
    </div>
  );
};
