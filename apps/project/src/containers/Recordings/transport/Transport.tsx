import { formatDuration } from "@repo/lib";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
} from "@repo/ui";
import {
  MdForward10,
  MdFullscreen,
  MdFullscreenExit,
  MdKeyboard,
  MdReplay10,
  MdSkipNext,
  MdSkipPrevious,
} from "react-icons/md";
import { PiPauseFill, PiPlayFill } from "react-icons/pi";

import { formatDateTime } from "../format";
import type { Range } from "../timeline/timelineView";
import { VolumeControl } from "./VolumeControl";
import type { Playback } from "./usePlayback";
import { SHORTCUTS } from "./useShortcuts";
import type { Volume } from "./useVolume";

const SPEEDS = [1, 2, 4, 8, 16];

export type SoundSource = { id: string; label: string };

const selectClass = "h-7 rounded-sm border border-stroke px-1 text-xs";

const IconButton = ({
  title,
  onClick,
  disabled,
  primary,
  className,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  className?: string;
  children: React.ReactNode;
}) => (
  <Button
    size="icon"
    variant={primary ? undefined : "ghost"}
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={className}
  >
    {children}
  </Button>
);

export const Transport = ({
  ready,
  failed,
  position,
  playing,
  playback,
  whole,
  sound,
  sources,
  source,
  onSourceChange,
  fullscreen,
  onFullscreen,
  onSeek,
}: {
  ready: boolean;
  failed: boolean;
  position: number | null;
  playing: boolean;
  playback: Playback;
  whole: Range;
  sound: Volume;
  sources: SoundSource[];
  source: string;
  onSourceChange: (id: string) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  onSeek: (at: number) => void;
}) => {
  const { previous, next, speed, skip } = playback;
  const at = position ?? whole.from;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stroke px-3 py-1.5">
      <div className="flex items-center gap-1">
        <IconButton
          title="Previous moment (Shift ←)"
          disabled={!previous}
          onClick={() => previous && onSeek(previous.at)}
        >
          <MdSkipPrevious className="size-5" />
        </IconButton>
        <IconButton
          title="Back 10 seconds (←)"
          disabled={!ready}
          onClick={() => onSeek(at - 10_000)}
        >
          <MdReplay10 className="size-5" />
        </IconButton>
        <IconButton
          primary
          title={playing ? "Pause (Space)" : "Play (Space)"}
          disabled={!ready}
          onClick={playback.toggle}
        >
          {playing ? <PiPauseFill /> : <PiPlayFill />}
        </IconButton>
        <IconButton
          title="Forward 10 seconds (→)"
          disabled={!ready}
          onClick={() => onSeek(at + 10_000)}
        >
          <MdForward10 className="size-5" />
        </IconButton>
        <IconButton
          title="Next moment (Shift →)"
          disabled={!next}
          onClick={() => next && onSeek(next.at)}
        >
          <MdSkipNext className="size-5" />
        </IconButton>
      </div>
      <div className="flex items-baseline gap-3">
        <span className="text-sm tabular-nums">
          {ready && position !== null
            ? `${formatDuration(position - whole.from)} / ${formatDuration(whole.to - whole.from)}`
            : failed
              ? "Couldn't load"
              : "Loading…"}
        </span>
        <span className="hidden text-xs tabular-nums text-secondary xl:inline">
          {position !== null && formatDateTime(position)}
        </span>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {playback.canSkip && (
          <label className="flex items-center gap-2 text-xs">
            <Switch checked={skip} onCheckedChange={playback.setSkip} />
            Skip quiet parts
          </label>
        )}
        <select
          aria-label="Speed"
          className={selectClass}
          value={speed}
          onChange={(e) => playback.setSpeed(Number(e.target.value))}
        >
          {SPEEDS.map((value) => (
            <option key={value} value={value}>
              {value}×
            </option>
          ))}
        </select>
        <div className="flex items-center">
          <VolumeControl name="Recording" volume={sound} />
          {sources.length > 1 && (
            <select
              aria-label="Sound from"
              title="Whose sound to hear"
              className={`${selectClass} max-w-36`}
              value={source}
              onChange={(e) => onSourceChange(e.target.value)}
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center">
          {!fullscreen && (
            <>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Keyboard shortcuts"
                    className="hidden lg:inline-flex"
                  >
                    <MdKeyboard className="size-5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-3 text-sm">
                  <p className="mb-2 font-medium">Keyboard shortcuts</p>
                  <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
                    {SHORTCUTS.map(([keys, action]) => (
                      <div key={keys} className="contents">
                        <dt>
                          <kbd className="whitespace-nowrap rounded-sm border border-stroke bg-gray-50 px-1.5 py-0.5 text-xs">
                            {keys}
                          </kbd>
                        </dt>
                        <dd className="text-secondary">{action}</dd>
                      </div>
                    ))}
                  </dl>
                </PopoverContent>
              </Popover>
            </>
          )}
          <IconButton title="Full screen (F)" onClick={onFullscreen}>
            {fullscreen ? (
              <MdFullscreenExit className="size-5" />
            ) : (
              <MdFullscreen className="size-5" />
            )}
          </IconButton>
        </div>
      </div>
    </div>
  );
};
