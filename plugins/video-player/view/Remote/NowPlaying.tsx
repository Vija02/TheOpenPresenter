import { formatDuration } from "@repo/lib";
import { Button, cn } from "@repo/ui";
import {
  SequenceRepeat,
  UniversalVideo,
  VideoPlaybackState,
} from "@repo/video";
import {
  VideoPlayer,
  isYouTubeUrl,
  useComputedPlaybackState,
} from "@repo/video/client";
import { useMemo } from "react";
import {
  FaBackwardStep,
  FaForwardStep,
  FaPause,
  FaPlay,
} from "react-icons/fa6";
import { MdClosedCaption, MdRepeat, MdRepeatOne } from "react-icons/md";
import { TbPlayerTrackNext } from "react-icons/tb";
import { Scrubber } from "react-scrubber";

import { useSaveVideoDuration } from "../useSaveVideoDuration";
import { SpeedButton } from "./SpeedButton";
import { VideoPlayerControls } from "./useVideoPlayerControls";

const nextRepeatMode: Record<SequenceRepeat, SequenceRepeat> = {
  off: "all",
  all: "one",
  one: "off",
};
const repeatModeLabel: Record<SequenceRepeat, string> = {
  off: "Repeat off",
  all: "Repeat all videos",
  one: "Repeat video",
};

export const NowPlaying = ({
  video,
  playbackState,
  autoplay,
  captions,
  repeatMode,
  controls,
}: {
  video: UniversalVideo;
  playbackState: VideoPlaybackState;
  autoplay: boolean;
  captions: boolean;
  repeatMode: SequenceRepeat;
  controls: VideoPlayerControls;
}) => {
  const duration = video.metadata.duration ?? 0;
  const { isPlaying, currentSeek, currentTimeSeconds } =
    useComputedPlaybackState(playbackState, duration);

  const saveDuration = useSaveVideoDuration(video.id);

  // Silent, since the sound is for the room
  const previewPlaybackState = useMemo(
    () => ({ ...playbackState, muted: true }),
    [playbackState],
  );

  const autoplayLabel = autoplay
    ? "Autoplay on: plays the next video when one finishes"
    : "Autoplay off";
  const captionsLabel = captions ? "Captions on" : "Captions off";

  return (
    <div
      data-testid="now-playing"
      className={cn(
        "stack-col items-stretch gap-2 p-2 mb-3 bg-white border-black/20 shadow-sm",
        "@lg:border @lg:rounded-sm",
        "@max-lg:-mx-3 @max-lg:-mt-3 @max-lg:px-3 @max-lg:border-b",
        "@max-lg:[@media(min-height:500px)]:sticky @max-lg:[@media(min-height:500px)]:-top-3 @max-lg:[@media(min-height:500px)]:z-20",
      )}
    >
      <div className="stack-col items-stretch gap-2">
        <div
          className="aspect-video w-full max-w-3xl self-center rounded-sm overflow-hidden bg-black pointer-events-none select-none"
          aria-hidden
          inert
        >
          <VideoPlayer
            key={video.id}
            video={video}
            playbackState={previewPlaybackState}
            captions={captions}
            onDurationChange={saveDuration}
          />
        </div>
        <div className="flex-1 min-w-0">
          <p className="hidden text-xs uppercase tracking-wide text-secondary @lg:block">
            Now playing
          </p>
          <p className="truncate font-bold">
            {video.metadata.title ?? video.url}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-y-1 @lg:flex @lg:gap-x-2.5">
        <div className="stack-row gap-1 order-3 @max-2xs:gap-0 @lg:gap-2.5 @lg:order-none">
          <Button
            variant="ghost"
            size="sm"
            className="@max-2xs:px-1.5"
            onClick={controls.previous}
            aria-label="Previous"
          >
            <FaBackwardStep />
          </Button>
          <Button
            variant={isPlaying ? "default" : "outline"}
            onClick={() => controls.toggleVideo(video.id)}
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <FaPause /> : <FaPlay />}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="@max-2xs:px-1.5"
            onClick={controls.next}
            aria-label="Next"
          >
            <FaForwardStep />
          </Button>
        </div>
        <div className="stack-row col-span-3 order-1 min-w-0 @lg:order-none @lg:flex-1">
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
            {duration > 0 ? formatDuration(duration * 1000) : "--:--"}
          </span>
        </div>
        <div className="stack-row gap-0 order-2 @lg:gap-2.5 @lg:order-none">
          <Button
            variant={repeatMode === "off" ? "ghost" : "default"}
            size="sm"
            className="@max-xs:px-1.5"
            onClick={() => controls.setRepeatMode(nextRepeatMode[repeatMode])}
            aria-label={repeatModeLabel[repeatMode]}
            title={repeatModeLabel[repeatMode]}
          >
            {repeatMode === "one" ? <MdRepeatOne /> : <MdRepeat />}
          </Button>
          <Button
            variant={autoplay ? "default" : "ghost"}
            size="sm"
            className="@max-xs:px-1.5"
            onClick={() => controls.setAutoplay(!autoplay)}
            aria-label={autoplayLabel}
            title={autoplayLabel}
          >
            <TbPlayerTrackNext />
          </Button>
        </div>
        <div className="stack-row gap-0 order-4 justify-self-end @lg:gap-2.5 @lg:order-none">
          {isYouTubeUrl(video.url) && (
            <Button
              variant={captions ? "default" : "ghost"}
              size="sm"
              className="@max-xs:px-1.5"
              onClick={() => controls.setCaptions(!captions)}
              aria-label={captionsLabel}
              title={captionsLabel}
            >
              <MdClosedCaption />
            </Button>
          )}
          <SpeedButton
            playbackRate={playbackState.playbackRate ?? 1}
            controls={controls}
          />
        </div>
      </div>
    </div>
  );
};
