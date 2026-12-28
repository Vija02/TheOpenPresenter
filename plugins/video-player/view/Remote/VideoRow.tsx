import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { formatDuration } from "@repo/lib";
import { Button, cn } from "@repo/ui";
import { InternalVideo, UniversalVideo } from "@repo/video";
import { isYouTubeUrl } from "@repo/video/client";
import { FaPause, FaPlay } from "react-icons/fa6";
import { IoMdClose } from "react-icons/io";
import { VscGripper } from "react-icons/vsc";

import { VideoThumbnail } from "./VideoThumbnail";
import { VideoPlayerControls } from "./useVideoPlayerControls";

const getSourceLabel = (video: UniversalVideo) => {
  if (video.isInternalVideo) return "Uploaded";
  if (isYouTubeUrl(video.url)) return "YouTube";
  if (video.url.includes("vimeo.com")) return "Vimeo";
  return "Link";
};

export const VideoRow = ({
  video,
  isActive,
  isPlaying,
  controls,
}: {
  video: UniversalVideo;
  isActive: boolean;
  isPlaying: boolean;
  controls: VideoPlayerControls;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: video.id });

  const title = video.metadata.title ?? video.url;
  // Uploads are added straight away, but can't play until transcoded
  const isProcessing =
    !!video.isInternalVideo && !(video as InternalVideo).hlsMediaName;
  const details = [
    getSourceLabel(video),
    (video.metadata.duration ?? 0) > 0
      ? formatDuration(video.metadata.duration! * 1000)
      : null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-testid="playlist-video"
      className={cn(
        "stack-row gap-2 p-1 rounded-sm border @md:gap-2.5",
        // Opaque so a dragged row covers the ones it passes
        isActive
          ? "bg-gray-100 border-fill-default"
          : "bg-white border-transparent",
        isDragging && "relative z-10 shadow-md",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        className="shrink-0 px-1 py-2 text-secondary cursor-grab touch-none active:cursor-grabbing"
        aria-label={`Reorder ${title}`}
        {...attributes}
        {...listeners}
      >
        <VscGripper />
      </button>
      <Button
        variant={isPlaying ? "default" : "outline"}
        size="sm"
        // Same width either way, so the row doesn't shift
        className="w-10 shrink-0"
        disabled={isProcessing}
        onClick={() => controls.toggleVideo(video.id)}
        aria-label={`${isPlaying ? "Pause" : "Play"} ${title}`}
      >
        {isPlaying ? <FaPause /> : <FaPlay />}
      </Button>
      {/* Narrow screens need the room for the title */}
      <VideoThumbnail
        video={video}
        isProcessing={isProcessing}
        className="hidden w-16 @sm:block"
      />
      <div className="flex-1 min-w-0">
        <p className="truncate font-medium">{title}</p>
        <p
          className="truncate text-xs text-secondary"
          data-testid={isProcessing ? "playlist-video-processing" : undefined}
        >
          {isProcessing ? "Processing..." : details}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => controls.removeVideo(video.id)}
        aria-label="Remove"
      >
        <IoMdClose />
      </Button>
    </div>
  );
};
