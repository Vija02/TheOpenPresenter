import { describe, expect, it } from "vitest";

import { type GoogleSlidesImportData, getEffectiveDisplayMode } from "../types";

const deck = (
  overrides: Partial<GoogleSlidesImportData> = {},
): GoogleSlidesImportData => ({
  importId: "deck",
  fetchId: "f",
  type: "googleslides",
  presentationId: "p",
  html: "",
  slideIds: ["a", "b"],
  thumbnailLinks: ["a.jpg", "b.jpg"],
  slideClickCounts: [0, 0],
  slideTransitionDurations: [0, 0],
  slideAutoplayDurations: [0, 0],
  ...overrides,
});

describe("Google Slides default display mode", () => {
  it("shows a deck with nothing animated as images", () => {
    expect(getEffectiveDisplayMode(deck(), undefined)).toBe("image");
  });

  it.each([
    ["a build", { slideClickCounts: [0, 2] }],
    ["a transition", { slideTransitionDurations: [500, 0] }],
    ["an autoplay animation", { slideAutoplayDurations: [0, 800] }],
    ["an older import", { slideTransitionDurations: undefined }],
    ["a missing image", { thumbnailLinks: ["a.jpg", ""] }],
  ])("keeps the embed for %s", (_, overrides) => {
    expect(getEffectiveDisplayMode(deck(overrides), undefined)).toBe(
      "googleslides",
    );
  });

  it("respects a mode someone picked", () => {
    expect(getEffectiveDisplayMode(deck(), { deck: "googleslides" })).toBe(
      "googleslides",
    );
  });
});
