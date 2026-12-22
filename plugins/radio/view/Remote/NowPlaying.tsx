import { formatDuration } from "@repo/lib";
import { Button } from "@repo/ui";
import { useComputedPlaybackState } from "@repo/video/client";
import {
  FaBackwardStep,
  FaForwardStep,
  FaPause,
  FaPlay,
} from "react-icons/fa6";
import { MdRepeat, MdRepeatOne } from "react-icons/md";
import { TbPlayerTrackNext } from "react-icons/tb";
import { Scrubber } from "react-scrubber";

import { RepeatMode } from "../../src/types";
import { trackTitle } from "../trackHelpers";
import { usePlaylistPosition } from "../usePlaylistPosition";
import { CrossfadeButton } from "./CrossfadeButton";
import { TrackThumbnail } from "./TrackThumbnail";
import { PlayerControls } from "./usePlayerControls";

const nextRepeatMode: Record<RepeatMode, RepeatMode> = {
  off: "all",
  all: "one",
  one: "off",
};
const repeatModeLabel: Record<RepeatMode, string> = {
  off: "Repeat off",
  all: "Repeat playlist",
  one: "Repeat track",
};

export const NowPlaying = ({ controls }: { controls: PlayerControls }) => {
  const {
    track,
    playbackState,
    isPlaying,
    repeatMode,
    crossfadeSeconds,
    autoplay,
  } = usePlaylistPosition();
  const duration = track?.metadata.duration ?? 0;
  const autoplayLabel = autoplay
    ? "Autoplay on: plays the next track when one finishes"
    : "Autoplay off";

  const { currentSeek, currentTimeSeconds } = useComputedPlaybackState(
    { ...playbackState, volume: 1 },
    duration,
  );

  if (!track) {
    return null;
  }

  return (
    <div
      data-testid="now-playing"
      className="stack-col items-stretch gap-2 p-2 border border-black/20 rounded-sm shadow-sm"
    >
      <div className="stack-row items-center">
        <TrackThumbnail track={track} className="w-20 @md:w-24" />
        <div className="flex-1 min-w-0">
          <p className="text-xs uppercase tracking-wide text-secondary">
            Now playing
          </p>
          <p className="truncate font-bold">{trackTitle(track)}</p>
          {track.metadata.author && (
            <p className="truncate text-xs text-secondary">
              {track.metadata.author}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 @lg:flex-nowrap">
        <div className="stack-row order-2 @lg:order-none">
          <Button
            variant="ghost"
            size="sm"
            onClick={controls.previous}
            aria-label="Previous"
          >
            <FaBackwardStep />
          </Button>
          <Button
            variant={isPlaying ? "default" : "outline"}
            onClick={() => controls.toggleTrack(track.id)}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <FaPause /> : <FaPlay />}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={controls.next}
            aria-label="Next"
          >
            <FaForwardStep />
          </Button>
        </div>
        <div className="stack-row basis-full order-1 @lg:order-none @lg:basis-auto @lg:flex-1 min-w-0">
          <span className="text-xs tabular-nums text-secondary">
            {formatDuration(currentTimeSeconds * 1000)}
          </span>
          <div className="flex-1 flex items-center">
            <Scrubber
              min={0}
              max={0.999999}
              value={currentSeek}
              onScrubStart={controls.startSeeking}
              onScrubChange={controls.updateSeeking}
              onScrubEnd={controls.endSeeking}
            />
          </div>
          <span className="text-xs tabular-nums text-secondary">
            {duration ? formatDuration(duration * 1000) : "--:--"}
          </span>
        </div>
        <div className="stack-row order-3 ml-auto @lg:order-none @lg:ml-0">
          <Button
            variant={repeatMode === "off" ? "ghost" : "default"}
            size="sm"
            onClick={() => controls.setRepeatMode(nextRepeatMode[repeatMode])}
            aria-label={repeatModeLabel[repeatMode]}
            title={repeatModeLabel[repeatMode]}
          >
            {repeatMode === "one" ? <MdRepeatOne /> : <MdRepeat />}
          </Button>
          <Button
            variant={autoplay ? "default" : "ghost"}
            size="sm"
            onClick={() => controls.setAutoplay(!autoplay)}
            aria-label={autoplayLabel}
            title={autoplayLabel}
          >
            <TbPlayerTrackNext />
          </Button>
          <CrossfadeButton
            crossfadeSeconds={crossfadeSeconds}
            controls={controls}
          />
        </div>
      </div>
    </div>
  );
};
