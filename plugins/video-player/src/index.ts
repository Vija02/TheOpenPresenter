import {
  ObjectToTypedMap,
  Plugin,
  PluginContext,
  RegisterOnPluginDataLoaded,
  RegisterOnRendererDataLoaded,
  ServerPluginApi,
  TRPCObject,
  YjsWatcher,
  setAudioIsPlaying,
} from "@repo/base-plugin/server";
import { TypedArray, TypedMap, extractMediaName } from "@repo/lib";
import { logger as rawLogger } from "@repo/observability";
import {
  InternalVideo,
  VideoPlaybackState,
  createVideoPlaybackState,
} from "@repo/video";
import getYouTubeID from "get-youtube-id";
import { proxy } from "valtio";
import { bind } from "valtio-yjs";
import * as Y from "yjs";
import { Innertube, UniversalCache } from "youtubei.js";
import type { YTNodes } from "youtubei.js";
import z from "zod";

import {
  pluginName,
  remoteWebComponentTag,
  rendererWebComponentTag,
} from "./consts";
import {
  migratePluginDataV1ToV2,
  migrateRendererDataV1ToV2,
} from "./migrate/v1";
import { sample } from "./sample";
import { PluginBaseData, PluginRendererData } from "./types";
import { getYoutubeMetadata } from "./youtubeMetadata";

// TODO: HACK: Remove this soon
let hack_serverPluginApi: ServerPluginApi;

export const init = (serverPluginApi: ServerPluginApi) => {
  hack_serverPluginApi = serverPluginApi;
  serverPluginApi.registerCSPDirective(pluginName, {
    "script-src": [
      "https://www.youtube.com",
      "cdn.jsdelivr.net",
      "cdnjs.cloudflare.com",
      "https://player.vimeo.com",
      "https://fast.wistia.com",
    ],
    "frame-src": ["https://www.youtube.com", "https://player.vimeo.com"],
    // To play HLS or DASH from arbitrary source, we unfortunately need to relax this
    "connect-src": ["*"],
    "media-src": ["blob:"],
  });
  serverPluginApi.registerTrpcAppRouter(getAppRouter);
  serverPluginApi.onPluginDataCreated(pluginName, onPluginDataCreated);
  serverPluginApi.onPluginDataLoaded(pluginName, onPluginDataLoaded);
  serverPluginApi.onRendererDataCreated(pluginName, onRendererDataCreated);
  serverPluginApi.onRendererDataLoaded(pluginName, onRendererDataLoaded);
  serverPluginApi.registerSample(pluginName, sample);
  serverPluginApi.registerSceneCreator(pluginName, {
    title: "Video Player",
    description:
      "Play videos from sources like YouTube and Vimeo. You can also upload your own video.",
    categories: ["Media"],
    icon: "video",
  });

  serverPluginApi.serveStatic(pluginName, "out");

  serverPluginApi.loadJsOnRemoteView(pluginName, `${pluginName}-remote.es.js`);
  serverPluginApi.registerRemoteViewWebComponent(
    pluginName,
    remoteWebComponentTag,
  );
  serverPluginApi.loadCssOnRemoteView(pluginName, "RemoteEntry.css");
  serverPluginApi.loadJsOnRendererView(
    pluginName,
    `${pluginName}-renderer.es.js`,
  );
  serverPluginApi.registerRendererViewWebComponent(
    pluginName,
    rendererWebComponentTag,
  );
};

let innertubePromise: Promise<Innertube> | null = null;
const getInnertube = () => {
  innertubePromise ??= Innertube.create({
    cache: new UniversalCache(false),
    generate_session_locally: true,
  }).catch((err) => {
    innertubePromise = null;
    throw err;
  });
  return innertubePromise;
};

const onPluginDataCreated = (
  pluginInfo: ObjectToTypedMap<Plugin<PluginBaseData>>,
) => {
  pluginInfo.get("pluginData")?.set("videos", new Y.Array() as TypedArray<any>);

  return {};
};

const onPluginDataLoaded: RegisterOnPluginDataLoaded<
  PluginBaseData,
  PluginRendererData
> = (pluginInfo, context, { getRendererData }) => {
  migratePluginDataV1ToV2(pluginInfo);

  const logger = rawLogger.child({
    context,
    plugin: pluginInfo.get("plugin"),
    pluginData: pluginInfo.get("pluginData")?.toJSON(),
  });

  const data = proxy(pluginInfo.toJSON() as Plugin<PluginBaseData>);
  const unbind = bind(data, pluginInfo as any);

  const serverPluginApi = hack_serverPluginApi;

  // Ensure video states exist for all videos in all renderers
  const ensureVideoStatesInAllRenderers = () => {
    const renderers = getRendererData();
    const videos = data.pluginData.videos;

    for (const rendererData of Object.values(renderers)) {
      const videoStatesMap = rendererData.get("videoStates");
      if (!videoStatesMap) continue;

      for (const video of videos) {
        if (!videoStatesMap.has(video.id)) {
          // Get volume from first existing video state, or default to 1
          const firstState = videoStatesMap.values().next().value;
          const currentVolume = firstState?.get("volume") ?? 1;
          // Repeating one loops every video, so new ones join in
          const onFinishBehaviour =
            firstState?.get("onFinishBehaviour") ?? "pause";
          const playbackRate = firstState?.get("playbackRate") ?? 1;

          const newState = createVideoPlaybackState({
            volume: currentVolume,
            onFinishBehaviour,
            playbackRate,
          });

          const stateMap = new Y.Map() as TypedMap<VideoPlaybackState>;
          stateMap.set("uid", newState.uid);
          stateMap.set("isPlaying", newState.isPlaying);
          stateMap.set("volume", newState.volume);
          stateMap.set("seek", newState.seek);
          stateMap.set("startedAt", newState.startedAt);
          stateMap.set("onFinishBehaviour", newState.onFinishBehaviour);
          stateMap.set("playbackRate", playbackRate);

          videoStatesMap.set(video.id, stateMap);
        }
      }
    }
  };

  const checkTranscoded = async (videoUUID: string) => {
    // DEBT: Change to listen rather than polling
    return await new Promise<
      NonNullable<
        Awaited<ReturnType<typeof serverPluginApi.media.getVideoMetadata>>
      >
    >(async (resolve, reject) => {
      try {
        let metadata = await serverPluginApi.media.getVideoMetadata(videoUUID);

        if (!metadata || !metadata.hlsMediaId) {
          const interval = setInterval(async () => {
            metadata = await serverPluginApi.media.getVideoMetadata(videoUUID);

            if (metadata && metadata.hlsMediaId) {
              clearInterval(interval);
              resolve(metadata);
            }
          }, 3000);
        } else {
          resolve(metadata);
        }
      } catch (e) {
        reject(e);
      }
    });
  };

  let isDisposed = false;
  // One try per load, so a video that can't be read isn't asked for repeatedly
  const lookedUpVideoIds = new Set<string>();

  // For pasted links
  const fillYoutubeMetadata = () => {
    for (const { id, url, isInternalVideo, metadata } of data.pluginData
      .videos) {
      if (isInternalVideo || metadata.title || lookedUpVideoIds.has(id)) {
        continue;
      }
      const youtubeId = getYouTubeID(url);
      if (!youtubeId) continue;

      lookedUpVideoIds.add(id);
      getYoutubeMetadata(youtubeId, getInnertube, (err) => {
        // The session may be stale or stuck, so the next lookup gets a new one
        innertubePromise = null;
        logger.warn({ err, url }, "YouTube lookup failed, trying oEmbed");
      })
        .then(({ title, thumbnailUrl, duration }) => {
          if (isDisposed) return;
          const target = data.pluginData.videos.find((x) => x.id === id);
          if (!target) return;
          target.metadata.title = title;
          target.metadata.thumbnailUrl = thumbnailUrl;
          // The player may have reported it already
          if (duration && !target.metadata.duration) {
            target.metadata.duration = duration;
          }
          // Reordering inserts a copy, which can miss this and need another go
          lookedUpVideoIds.delete(id);
        })
        .catch((err) => {
          logger.warn({ err, url }, "Failed to get YouTube metadata");
        });
    }
  };

  const run = async () => {
    // Check if HLS
    for (let i = 0; i < data.pluginData.videos.length; i++) {
      const video = data.pluginData.videos[i]!;

      if (video.isInternalVideo) {
        const internalVideo = video as InternalVideo;
        const splittedUrl = internalVideo.url.split("/");
        const videoMediaName = splittedUrl[splittedUrl.length - 1]!;
        const { uuid: videoUUID } = extractMediaName(videoMediaName);

        // If not yet done, let's check
        if (!internalVideo.hlsMediaName) {
          logger.trace({ videoUUID }, "Checking transcode status");
          checkTranscoded(videoUUID).then((metadata) => {
            // By id, since the playlist may have been reordered meanwhile
            const target = data.pluginData.videos.find(
              (x) => x.id === video.id,
            ) as InternalVideo | undefined;
            if (!target) return;
            target.hlsMediaName = metadata.hlsMediaName ?? null;
            target.thumbnailMediaName = metadata.thumbnailMediaName ?? null;
            target.metadata.duration = metadata.duration;
          });
        }
      }
    }
  };

  // Run on load
  run();
  fillYoutubeMetadata();
  ensureVideoStatesInAllRenderers();

  // Watch for newly added videos
  const yjsWatcher = new YjsWatcher(pluginInfo as Y.Map<any>);
  yjsWatcher.watchYjs(
    (x: Plugin<PluginBaseData>) => x.pluginData.videos,
    () => {
      run();
      fillYoutubeMetadata();
      ensureVideoStatesInAllRenderers();
    },
  );

  return {
    dispose: () => {
      isDisposed = true;
      unbind();
      yjsWatcher.dispose();
    },
  };
};

const onRendererDataCreated = (
  rendererData: ObjectToTypedMap<PluginRendererData>,
) => {
  rendererData.set("activeVideoId", null);
  rendererData.set("videoStates", new Y.Map<any>() as TypedMap<any>);
  rendererData.set("autoplay", false);
  rendererData.set("repeatMode", "off");
  rendererData.set("captions", false);

  return {};
};

const onRendererDataLoaded: RegisterOnRendererDataLoaded<PluginRendererData> = (
  rendererData,
  _context,
  { onSceneVisibilityChange },
) => {
  migrateRendererDataV1ToV2(rendererData);

  const yjsWatcher = new YjsWatcher(rendererData as Y.Map<any>);

  // Watch videoStates for audio playing state
  yjsWatcher.watchYjs(
    (x: PluginRendererData) => x.videoStates,
    () => {
      const activeVideoId = rendererData.get("activeVideoId");
      if (activeVideoId) {
        const videoState = rendererData.get("videoStates")?.get(activeVideoId);
        const isPlaying = videoState?.get("isPlaying");

        setAudioIsPlaying(rendererData, isPlaying);
      } else {
        setAudioIsPlaying(rendererData, false);
      }
    },
  );

  return {
    dispose: () => {
      yjsWatcher.dispose();
    },
  };

  // onSceneVisibilityChange((visibility: boolean) => {
  //   if (!visibility) {
  //     // PAUSE
  //     rendererData.set("isPlaying", false);
  //   }
  // });
};

const getAppRouter = (t: TRPCObject) => {
  return t.router({
    videoPlayer: {
      search: t.publicProcedure
        .input(
          z.object({
            title: z.string(),
          }),
        )
        .query(async (opts) => {
          const yt = await Innertube.create({
            cache: new UniversalCache(false),
            generate_session_locally: true,
          });

          const res = await yt.search(opts.input.title, { type: "video" });

          return {
            results: (
              res.results.filter((x) => x.type === "Video") as YTNodes.Video[]
            ).map((x: YTNodes.Video) => ({
              ...x,
              duration: x.duration,
            })) as unknown as YTNodes.Video[],
            refinements: res.refinements,
          };
        }),
      searchSuggestion: t.procedure
        .input(
          z.object({
            title: z.string(),
          }),
        )
        .query(async (opts) => {
          const yt = await Innertube.create({
            cache: new UniversalCache(false),
            generate_session_locally: true,
          });

          const res = await yt.getSearchSuggestions(opts.input.title);

          return {
            results: res,
          };
        }),
    },
  });
};

export type AppRouter = ReturnType<typeof getAppRouter>;

export * from "./types";
