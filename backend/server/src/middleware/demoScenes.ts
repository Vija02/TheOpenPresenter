import { YjsState } from "@repo/base-plugin/server";
import {
  type LayoutDoc,
  createLayoutDoc,
  createShapeElement,
  videoPaint,
} from "@repo/layout";
import type { Video } from "@repo/video";
import { typeidUnboxed } from "typeid-js";
import { proxy } from "valtio";
import { bind } from "valtio-yjs";
import * as Y from "yjs";

import { DEMO_RADIO_TRACKS } from "./demoRadioTracks";
import { DEMO_SONGS } from "./demoSongs";

/**
 * Scenes used to pre-populate projects: the temporary /init-demo projects
 * and the sample project a new organization starts with
 */

/** Local mirror of the plugin's pluginData shape */
type SlidesImportData = {
  importId: string;
  name?: string;
  fetchId: string;
  type: "pdf";
  thumbnailLinks: string[];
  slideClickCounts: number[];
  slideIds: string[];
};
type SlidesPluginData = {
  imports: Record<string, SlidesImportData>;
  slideOrder: string[];
};
type VideoPluginData = {
  videos: Video[];
};
type RadioPluginData = {
  url: string;
  tracks: unknown[];
};
type BiblePluginData = {
  passages: unknown[];
};
type LyricsPluginData = {
  songs: unknown[];
  looks: Record<string, unknown>;
};

/**
 * Default HLS video used by the seeded video-player plugin.
 */
const DEMO_VIDEO_URL =
  "https://stream.mux.com/VcmKA6aqzIzlg3MayLJDnbF55kX00mds028Z65QxvBYaA.m3u8";
const DEMO_VIDEO_THUMBNAIL_URL =
  "https://image.mux.com/VcmKA6aqzIzlg3MayLJDnbF55kX00mds028Z65QxvBYaA/thumbnail.webp?time=2";
const DEMO_VIDEO_TITLE = "Big Buck Bunny (1m)";
const DEMO_VIDEO_DURATION_SECONDS = 60;

/** Slide images live at `${ROOT_URL}/images/{dir}/{1..count}.{ext}` */
const DEMO_DECKS = {
  product: { dir: "demo", ext: "jpg", count: 5, name: "Demo Slides" },
  church: {
    dir: "demo-church",
    ext: "webp",
    count: 11,
    name: "Sunday Worship",
  },
};

type DemoScene = {
  name?: string;
  pluginName: string;
  pluginData:
    | VideoPluginData
    | SlidesPluginData
    | LyricsPluginData
    | RadioPluginData
    | BiblePluginData;
  rendererPluginData?: Record<string, unknown>;
  activate?: boolean;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Build a Yjs document update populated with the given scenes
 */
export const buildProjectDocument = async (
  scenes: DemoScene[],
): Promise<Buffer> => {
  const yDoc = YjsState.createEmptyState();
  const state = yDoc.getMap();

  const mainState = proxy({} as any);
  const unbind = bind(mainState, state as any);

  let order = 0;
  let activeSceneId: string | null = null;

  for (const scene of scenes) {
    const sceneId = typeidUnboxed("scene");
    const pluginId = typeidUnboxed("plugin");
    order += 1;
    mainState.data[sceneId] = {
      name: scene.name ?? "",
      order,
      type: "scene",
      children: {
        [pluginId]: {
          plugin: scene.pluginName,
          order: 1,
          pluginData: scene.pluginData,
        },
      },
    };
    if (scene.rendererPluginData) {
      mainState.renderer["1"].children[sceneId] = {
        [pluginId]: scene.rendererPluginData,
      };
    }
    if (scene.activate && !activeSceneId) {
      activeSceneId = sceneId;
    }
  }

  if (activeSceneId) {
    mainState.renderer["1"].currentScene = activeSceneId;
  }

  // Give valtio-yjs a tick to flush its mutations into the underlying Y.Doc
  // before we encode the update.
  await wait(0);
  unbind();
  return Buffer.from(Y.encodeStateAsUpdate(yDoc));
};

/** A Slides scene with one of the decks in `public/images` */
const buildSlidesScene = ({
  activate,
  deck = DEMO_DECKS.product,
}: {
  activate: boolean;
  deck?: (typeof DEMO_DECKS)[keyof typeof DEMO_DECKS];
}): DemoScene => {
  const rootUrl = (process.env.ROOT_URL ?? "").replace(/\/$/, "");
  const slidesImportId = typeidUnboxed("import");
  const slidesImport: SlidesImportData = {
    importId: slidesImportId,
    name: deck.name,
    fetchId: typeidUnboxed("fetch"),
    type: "pdf",
    thumbnailLinks: Array.from(
      { length: deck.count },
      (_, i) => `${rootUrl}/images/${deck.dir}/${i + 1}.${deck.ext}`,
    ),
    slideClickCounts: Array.from({ length: deck.count }, () => 0),
    slideIds: Array.from({ length: deck.count }, (_, i) => String(i)),
  };
  return {
    name: "Slides",
    pluginName: "slides",
    activate,
    pluginData: {
      imports: { [slidesImportId]: slidesImport },
      slideOrder: Array.from(
        { length: deck.count },
        (_, i) => `${slidesImportId}:${i}`,
      ),
    } satisfies SlidesPluginData,
  };
};

/**
 * Build the default demo scenes: one Slides scene and Video Player scene pre-populated
 */
export const buildDemoScenes = (): DemoScene[] => {
  const slidesScene = buildSlidesScene({ activate: true });

  const videoPlayerScene: DemoScene = {
    name: "Video Player",
    pluginName: "video-player",
    pluginData: {
      videos: [
        {
          id: typeidUnboxed("video"),
          url: DEMO_VIDEO_URL,
          metadata: {
            title: DEMO_VIDEO_TITLE,
            thumbnailUrl: DEMO_VIDEO_THUMBNAIL_URL,
            duration: DEMO_VIDEO_DURATION_SECONDS,
          },
        },
      ],
    } satisfies VideoPluginData,
  };

  return [slidesScene, videoPlayerScene];
};

/** Mirrors the lyrics plugin's `MAIN_LOOK` and `BACKGROUND_ELEMENT_ID` */
const LYRICS_MAIN_LOOK = "main";
const LYRICS_BACKGROUND_ELEMENT_ID = "background";

/** Same shape as the lyrics plugin's `backgroundFromMedia` for a video */
const buildVideoBackground = (song: (typeof DEMO_SONGS)[number]): LayoutDoc =>
  createLayoutDoc({
    elements: [
      createShapeElement({
        id: LYRICS_BACKGROUND_ELEMENT_ID,
        name: "Background",
        fill: videoPaint({
          id: typeidUnboxed("video"),
          url: `https://stream.mux.com/${song.muxPlaybackId}.m3u8`,
          hlsMediaName: null,
          thumbnailMediaName: null,
          title: song.backgroundTitle,
          duration: song.backgroundDuration,
          thumbnailUrl: `https://image.mux.com/${song.muxPlaybackId}/thumbnail.webp?time=2`,
        }),
        locked: true,
      }),
    ],
  });

/**
 * Build the church demo: a Lyrics scene, optionally with a few songs each on
 * its own motion background. With songs, it also gets a Music Player stocked
 * with worship tracks, a Video Player with a worship video, a Bible scene with
 * John 3:16, and a Sunday service slide deck
 */
export const buildLyricsScenes = ({
  withSongs,
  maxSongs,
}: {
  withSongs: boolean;
  maxSongs?: number;
}): DemoScene[] => {
  const songs = (withSongs ? DEMO_SONGS.slice(0, maxSongs) : []).map(
    (song) => ({
      id: typeidUnboxed(),
      title: song.title,
      author: song.author,
      content: song.content,
      setting: { displayType: "sections" },
      looks: {
        [LYRICS_MAIN_LOOK]: {
          template: null,
          background: buildVideoBackground(song),
        },
      },
      _imported: false,
    }),
  );

  const lyricsScene: DemoScene = {
    name: "Lyrics",
    pluginName: "lyrics-presenter",
    activate: true,
    pluginData: {
      songs,
      looks: {},
    } satisfies LyricsPluginData,
    rendererPluginData: {
      songId: songs[0]?.id ?? null,
      currentIndex: songs.length > 0 ? 0 : null,
      backgroundRun: null,
    },
  };

  if (!withSongs) return [lyricsScene];

  const radioScene: DemoScene = {
    name: "Music Player",
    pluginName: "radio",
    pluginData: {
      url: "",
      tracks: DEMO_RADIO_TRACKS,
    } satisfies RadioPluginData,
    rendererPluginData: {
      url: null,
      isPlaying: false,
      volume: 1,
      activeTrackId: DEMO_RADIO_TRACKS[0]?.id ?? null,
      trackState: {
        uid: Math.random().toString(),
        isPlaying: false,
        volume: 1,
        muted: false,
        seek: 0,
        startedAt: Date.now(),
        onFinishBehaviour: "pause",
      },
      repeatMode: "off",
      crossfadeSeconds: 0,
      fadingOutTrack: null,
    },
  };

  const DEMO_VIDEO_ID = "video_01m4hka33heshvgw7d703rhw6g";
  const videoPlayerScene: DemoScene = {
    name: "Video Player",
    pluginName: "video-player",
    pluginData: {
      videos: [
        {
          id: DEMO_VIDEO_ID,
          url: "https://www.youtube.com/watch?v=f2oxGYpuLkw",
          metadata: {
            title:
              "Praise (feat. Brandon Lake, Chris Brown & Chandler Moore) | Elevation Worship",
            duration: 305,
            thumbnailUrl:
              "https://i.ytimg.com/vi/f2oxGYpuLkw/hq720.jpg?sqp=-oaymwEjCOgCEMoBSFryq4qpAxUIARUAAAAAGAElAADIQj0AgKJDeAE=&rs=AOn4CLACfuL-mxsLTHZ6OzzBH6EdPpFWNg",
          },
        },
      ],
    } satisfies VideoPluginData,
    rendererPluginData: {
      activeVideoId: DEMO_VIDEO_ID,
      videoStates: {
        [DEMO_VIDEO_ID]: {
          uid: Math.random().toString(),
          isPlaying: false,
          volume: 1,
          seek: 0,
          startedAt: Date.now(),
          onFinishBehaviour: "pause",
        },
      },
    },
  };

  const bibleScene: DemoScene = {
    name: "Bible",
    pluginName: "bible",
    pluginData: {
      passages: [
        {
          id: typeidUnboxed(),
          reference: "John 3:16",
          translationId: "eng_kjv",
          translationName: "King James (Authorized) Version",
          translationAbbreviation: "KJAV",
          verses: [
            {
              bookId: "JHN",
              bookName: "John",
              chapter: 3,
              verse: 16,
              text: "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
            },
          ],
        },
      ],
    } satisfies BiblePluginData,
  };

  return [
    lyricsScene,
    radioScene,
    videoPlayerScene,
    bibleScene,
    buildSlidesScene({ activate: false, deck: DEMO_DECKS.church }),
  ];
};
