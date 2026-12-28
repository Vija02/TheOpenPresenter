// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { getYoutubeMetadata } from "../youtubeMetadata";

const id = "aaaaaaaaaa1";
const thumbnailUrl = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const innertube = (basic_info: object) => async () =>
  ({ getBasicInfo: async () => ({ basic_info }) }) as any;

const stubOembed = (response: Response) => {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("getYoutubeMetadata", () => {
  it("reads the title and duration", async () => {
    const fetchMock = stubOembed(new Response());
    expect(
      await getYoutubeMetadata(id, innertube({ title: "A", duration: 60 })),
    ).toEqual({ title: "A", duration: 60, thumbnailUrl });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves out the duration of a livestream", async () => {
    expect(
      await getYoutubeMetadata(id, innertube({ title: "Live", duration: 0 })),
    ).toEqual({ title: "Live", thumbnailUrl });
  });

  it("falls back to oEmbed when YouTube withholds the details", async () => {
    stubOembed(Response.json({ title: "B" }));
    const onLookupFailed = vi.fn();
    expect(await getYoutubeMetadata(id, innertube({}), onLookupFailed)).toEqual(
      { title: "B", thumbnailUrl },
    );
    expect(onLookupFailed).toHaveBeenCalledOnce();
  });

  it("falls back to oEmbed when YouTube never answers", async () => {
    vi.useFakeTimers();
    stubOembed(Response.json({ title: "B" }));
    const result = getYoutubeMetadata(id, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ title: "B", thumbnailUrl });
  });

  it("rejects when the video doesn't exist", async () => {
    stubOembed(new Response("Bad Request", { status: 400 }));
    await expect(getYoutubeMetadata(id, innertube({}))).rejects.toThrow("400");
  });
});
