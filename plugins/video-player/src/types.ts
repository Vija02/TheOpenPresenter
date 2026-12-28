import { PluginRendererState } from "@repo/base-plugin";
import {
  SequenceRepeat,
  UniversalVideo,
  VideoPlaybackState,
} from "@repo/video";

export type PluginBaseData = {
  videos: UniversalVideo[];
};

export type PluginRendererData = PluginRendererState & {
  activeVideoId: string | null;
  videoStates: Record<string, VideoPlaybackState>;
  autoplay?: boolean;
  repeatMode?: SequenceRepeat;
  captions?: boolean;
};
