import { describe, expect, it, vi } from "vitest";

import { YouTubeCaptionsApi, applyCaptions } from "../youtubeCaptions";

const createApi = (track?: object, modules = ["captions"]) =>
  ({
    getOptions: () => modules,
    getOption: () => track,
    setOption: vi.fn(),
  }) as unknown as YouTubeCaptionsApi;

describe("applyCaptions", () => {
  it.each([
    ["hides them", false, { languageCode: "id" }, {}],
    [
      "shows the track YouTube picked",
      true,
      { languageCode: "id" },
      { languageCode: "id" },
    ],
    ["falls back to English", true, {}, { languageCode: "en" }],
  ])("%s", (_, enabled, picked, expected) => {
    const api = createApi(picked);
    applyCaptions(api, enabled);
    expect(api.setOption).toHaveBeenCalledWith("captions", "track", expected);
  });

  it("does nothing before the video starts", () => {
    const api = createApi(undefined, []);
    applyCaptions(api, true);
    expect(api.setOption).not.toHaveBeenCalled();
  });
});
