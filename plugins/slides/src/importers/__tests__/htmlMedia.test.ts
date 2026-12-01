import { Readable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GoogleSlidesImportData } from "../../types";
import { MEDIA_WAIT_MS, loadSlidesHtml } from "../googleSlides/htmlMedia";

const fakeApi = (files: Map<string, string>) => ({
  media: {
    getMedia: vi.fn(async (name: string) => {
      const content = files.get(name);
      if (content === undefined) {
        throw Object.assign(new Error(`ENOENT: ${name}`), { code: "ENOENT" });
      }
      return Readable.from([Buffer.from(content)]);
    }),
  },
});

afterEach(() => {
  vi.useRealTimers();
});

describe("loadSlidesHtml", () => {
  it("reads imports from before the move from the document", async () => {
    const api = fakeApi(new Map());
    const html = await loadSlidesHtml(
      api as any,
      {
        html: "<p>old</p>",
      } as GoogleSlidesImportData,
    );
    expect(html).toBe("<p>old</p>");
    expect(api.media.getMedia).not.toHaveBeenCalled();
  });

  it("reads the media file once, then from memory", async () => {
    const api = fakeApi(new Map([["deck-a.txt", "<p>deck</p>"]]));
    const importData = {
      htmlMediaName: "deck-a.txt",
    } as GoogleSlidesImportData;

    expect(await loadSlidesHtml(api as any, importData)).toBe("<p>deck</p>");
    expect(await loadSlidesHtml(api as any, importData)).toBe("<p>deck</p>");
    expect(api.media.getMedia).toHaveBeenCalledTimes(1);
  });

  it("waits for a file still on its way from the other side", async () => {
    vi.useFakeTimers();
    const files = new Map<string, string>();
    const api = fakeApi(files);

    const loading = loadSlidesHtml(
      api as any,
      {
        htmlMediaName: "deck-b.txt",
      } as GoogleSlidesImportData,
    );
    await vi.advanceTimersByTimeAsync(3_000);
    files.set("deck-b.txt", "<p>synced</p>");
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await loading).toBe("<p>synced</p>");
  });

  it("gives up once the file doesn't arrive", async () => {
    vi.useFakeTimers();
    const api = fakeApi(new Map());

    const loading = loadSlidesHtml(
      api as any,
      {
        htmlMediaName: "deck-c.txt",
      } as GoogleSlidesImportData,
    );
    const failed = expect(loading).rejects.toThrow("ENOENT");
    await vi.advanceTimersByTimeAsync(MEDIA_WAIT_MS + 1_000);
    await failed;
  });

  it("fails at once on errors that waiting won't fix", async () => {
    const api = {
      media: {
        getMedia: vi.fn(async () => {
          throw Object.assign(new Error("Access Denied"), {
            name: "AccessDenied",
          });
        }),
      },
    };
    await expect(
      loadSlidesHtml(
        api as any,
        {
          htmlMediaName: "deck-d.txt",
        } as GoogleSlidesImportData,
      ),
    ).rejects.toThrow("Access Denied");
    expect(api.media.getMedia).toHaveBeenCalledTimes(1);
  });
});
