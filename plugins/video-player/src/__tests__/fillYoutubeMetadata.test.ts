// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Y from "yjs";

import { init } from "../index";
import { getYoutubeMetadata } from "../youtubeMetadata";

vi.mock("../youtubeMetadata", () => ({ getYoutubeMetadata: vi.fn() }));
const lookup = vi.mocked(getYoutubeMetadata);

const url = "https://www.youtube.com/watch?v=aaaaaaaaaa1";
const found = { title: "A", thumbnailUrl: "thumb", duration: 60 };

const createVideo = (id: string, videoUrl: string, metadata = {}) =>
  new Y.Map<unknown>([
    ["id", id],
    ["url", videoUrl],
    ["metadata", new Y.Map(Object.entries(metadata))],
  ]);

const load = (initial: Y.Map<unknown>[]) => {
  let onLoaded: any;
  const serverApi = new Proxy(
    {},
    {
      get: (_, key) => (_name: string, fn: unknown) => {
        if (key === "onPluginDataLoaded") onLoaded = fn;
      },
    },
  );
  init(serverApi as any);

  const videos = new Y.Array<Y.Map<unknown>>();
  videos.push(initial);
  const info = new Y.Map<unknown>([
    ["plugin", "video-player"],
    ["pluginData", new Y.Map([["videos", videos]])],
  ]);
  new Y.Doc().getMap("root").set("plugin", info);
  const { dispose } = onLoaded(info, {}, { getRendererData: () => ({}) });
  return { videos, dispose };
};

const titleAt = (videos: Y.Array<Y.Map<unknown>>, index: number) =>
  videos.toJSON()[index].metadata.title;

let dispose = () => {};
beforeEach(() => {
  lookup.mockReset().mockResolvedValue(found);
});
afterEach(() => dispose());

it("fills in existing and newly pasted links", async () => {
  const loaded = load([createVideo("old", url)]);
  dispose = loaded.dispose;
  await vi.waitFor(() => expect(titleAt(loaded.videos, 0)).toBe("A"));

  loaded.videos.push([createVideo("new", url)]);
  await vi.waitFor(() =>
    expect(loaded.videos.toJSON()[1].metadata).toEqual(found),
  );
  expect(lookup).toHaveBeenCalledTimes(2);
});

it("leaves other sites and titled videos alone", () => {
  dispose = load([
    createVideo("vimeo", "https://vimeo.com/76979871"),
    createVideo("titled", url, { title: "Kept" }),
  ]).dispose;
  expect(lookup).not.toHaveBeenCalled();
});

it("looks up again when a reorder brings back an untitled copy", async () => {
  const loaded = load([createVideo("a", url)]);
  dispose = loaded.dispose;
  await vi.waitFor(() => expect(titleAt(loaded.videos, 0)).toBe("A"));

  loaded.videos.doc!.transact(() => {
    loaded.videos.delete(0);
    loaded.videos.push([createVideo("a", url)]);
  });
  await vi.waitFor(() => expect(titleAt(loaded.videos, 0)).toBe("A"));
  expect(lookup).toHaveBeenCalledTimes(2);
});

it("tries a failing video only once per load", async () => {
  lookup.mockRejectedValue(new Error("unavailable"));
  const loaded = load([createVideo("a", url)]);
  dispose = loaded.dispose;
  await vi.waitFor(() => expect(lookup).toHaveBeenCalledOnce());

  loaded.videos.push([createVideo("b", "https://vimeo.com/76979871")]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(lookup).toHaveBeenCalledOnce();
});
