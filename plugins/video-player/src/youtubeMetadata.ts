import type { Innertube } from "youtubei.js";

const TIMEOUT_MS = 10_000;

export type YoutubeMetadata = {
  title: string;
  thumbnailUrl: string;
  duration?: number;
};

const withTimeout = async <T>(promise: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("YouTube took too long to respond")),
      TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/** Has no duration, but isn't blocked on servers like the main lookup can be */
const getOembedTitle = async (youtubeId: string) => {
  const videoUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
  const res = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`YouTube oEmbed returned ${res.status}`);
  const { title } = (await res.json()) as { title?: string };
  if (!title) throw new Error("YouTube oEmbed returned no title");
  return title;
};

export const getYoutubeMetadata = async (
  youtubeId: string,
  getInnertube: () => Promise<Pick<Innertube, "getBasicInfo">>,
  onLookupFailed?: (err: unknown) => void,
): Promise<YoutubeMetadata> => {
  const info = await withTimeout(
    getInnertube().then((yt) => yt.getBasicInfo(youtubeId)),
  )
    .then(({ basic_info, playability_status }) => {
      if (basic_info.title) return basic_info;
      throw new Error(
        `YouTube returned no title: ${playability_status?.reason ?? "no reason given"}`,
      );
    })
    .catch((err) => {
      onLookupFailed?.(err);
      return null;
    });

  const title = info?.title ?? (await getOembedTitle(youtubeId));

  return {
    title,
    thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    // Livestreams report 0
    ...(info?.duration ? { duration: info.duration } : {}),
  };
};
