import type { BrowserContext } from "@playwright/test";

export type StubVideo = {
  /** 11 characters, like a real YouTube id */
  videoId: string;
  title: string;
  author: string;
  /** In seconds */
  duration: number;
};

export type StubPlaylist = {
  playlistId: string;
  title: string;
  videos: StubVideo[];
};

const toResult = (video: StubVideo) => ({
  ...video,
  durationText: `0:${String(video.duration).padStart(2, "0")}`,
  thumbnailUrl: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
});

/**
 * Stands in for YouTube, so the specs don't depend on its search results or
 * on real playback. The music player's tRPC calls answer from `videos`, and
 * the embedded player loads a blank page. Its iframe still points at the
 * video, which is how the specs tell what the screen is playing.
 */
export const stubYoutube = async (
  context: BrowserContext,
  videos: StubVideo[],
  playlists: StubPlaylist[] = [],
) => {
  await context.route(/\/trpc\/musicPlayer\./, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const procedures = url.pathname.split("/").pop()!.split(",");
    // Saved playlists and the like don't talk to YouTube, so they go through
    if (!procedures.some((x) => /^musicPlayer\.(search|youtube)/.test(x))) {
      return route.fallback();
    }
    // Queries send their input in the url, mutations in the body
    const inputs =
      request.method() === "GET"
        ? JSON.parse(url.searchParams.get("input") ?? "{}")
        : request.postDataJSON();

    const body = procedures.map((procedure, i) => {
      if (procedure === "musicPlayer.search") {
        return { result: { data: { results: videos.map(toResult) } } };
      }

      const playlist = playlists.find(
        (x) => x.playlistId === inputs[i]?.playlistId,
      );
      if (procedure === "musicPlayer.youtubePlaylist" && playlist) {
        return {
          result: {
            data: {
              title: playlist.title,
              videos: playlist.videos.map(toResult),
              isTruncated: false,
            },
          },
        };
      }

      const video = videos.find((x) => inputs[i]?.url?.includes(x.videoId));
      if (procedure === "musicPlayer.youtubeMetadata" && video) {
        return { result: { data: toResult(video) } };
      }
      return { error: { message: "Not stubbed", code: -32603, data: {} } };
    });

    return route.fulfill({ status: 200, json: body });
  });

  await context.route(
    /^https:\/\/([\w-]+\.)?(youtube\.com|ytimg\.com)\//,
    (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "" }),
  );
};

/**
 * The video player's version of `stubYoutube`. Its search answers from
 * `videos`, with their durations, since the blank embedded player never
 * reports one and autoplay can't move on without it.
 */
export const stubVideoPlayerYoutube = async (
  context: BrowserContext,
  videos: StubVideo[],
) => {
  await context.route(/\/trpc\/videoPlayer\.search/, (route) =>
    route.fulfill({
      status: 200,
      json: [
        {
          result: {
            data: {
              results: videos.map((video) => ({
                type: "Video",
                video_id: video.videoId,
                title: { text: video.title },
                author: { name: video.author },
                duration: { seconds: video.duration },
                thumbnails: [
                  {
                    url: `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
                  },
                ],
                thumbnail_overlays: [],
              })),
              refinements: [],
            },
          },
        },
      ],
    }),
  );

  await context.route(
    /^https:\/\/([\w-]+\.)?(youtube\.com|ytimg\.com)\//,
    (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "" }),
  );
};

/**
 * A stand-in for YouTube's player script that only knows about captions. The
 * frame it runs in keeps the language showing in `window.shownCaptions`.
 * Call after `stubVideoPlayerYoutube`, which blanks the script otherwise.
 */
export const stubYoutubeCaptions = (context: BrowserContext) =>
  context.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        window.shownCaptions = "en";
        window.YT = {
          PlayerState: {},
          Player: class {
            constructor(_iframe, { events }) {
              setTimeout(() => events.onReady());
            }
            addEventListener() {}
            removeEventListener() {}
            getOptions() { return ["captions"]; }
            getOption(_module, option) {
              return option === "track" ? { languageCode: "en" } : [];
            }
            setOption(_module, _option, track) {
              window.shownCaptions = track.languageCode ?? null;
            }
            getDuration() { return 120; }
            getCurrentTime() { return 0; }
            getVideoLoadedFraction() { return 0; }
            getVolume() { return 100; }
            getPlaybackRate() { return 1; }
            getPlayerState() { return -1; }
            isMuted() { return true; }
            setVolume() {}
            setPlaybackRate() {}
            mute() {}
            unMute() {}
            seekTo() {}
            playVideo() {}
            pauseVideo() {}
            destroy() {}
          },
        };
        window.onYouTubeIframeAPIReady?.();
      `,
    }),
  );
