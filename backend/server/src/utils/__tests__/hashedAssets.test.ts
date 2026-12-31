import { ServerResponse } from "http";
import { describe, expect, it, vi } from "vitest";

import { cacheHashedAssets } from "../hashedAssets";

const isCached = (filePath: string) => {
  const setHeader = vi.fn();
  cacheHashedAssets({ setHeader } as unknown as ServerResponse, filePath);
  return setHeader.mock.calls.length > 0;
};

describe("cacheHashedAssets", () => {
  it.each([
    "/srv/apps/remote/dist/assets/index-DQTzAzPo.js",
    "/srv/apps/remote/dist/assets/index-CqLWhxBj.css",
    "/srv/plugins/bible/out/VerseView-ZxAf__YE.mjs",
    "/srv/plugins/radio/out/consts-C0HmIJ--.mjs",
    "C:\\top\\apps\\remote\\dist\\assets\\index-DQTzAzPo.js",
  ])("caches %s", (file) => expect(isCached(file)).toBe(true));

  it.each([
    "/srv/apps/remote/dist/index.html",
    "/srv/apps/remote/dist/favicon.ico",
    "/srv/plugins/audio-recorder/out/audio-recorder-renderer.es.js",
    "/srv/plugins/bible/out/RemoteEntry.css",
    "/srv/plugins/slides/out/gs-scripts/js/4208906906-viewer_app__en_gb.js",
  ])("doesn't cache %s", (file) => expect(isCached(file)).toBe(false));
});
