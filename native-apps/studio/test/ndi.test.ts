import { describe, expect, it } from "vitest";

import {
  cleanOptions,
  getNdiOptions,
  ndiPageUrl,
  ndiSourceName,
  saveNdiOptions,
  windowFor,
} from "../src/main/ndi/config";
import { unpremultiply } from "../src/main/ndi/pixels";

const HD = { width: 1920, height: 1080 };

describe("unpremultiply", () => {
  it("restores the colour of see-through pixels only", () => {
    const frame = new Uint8Array([
      ...[0, 0, 128, 128], // half-transparent red
      ...[10, 20, 30, 255], // opaque
      ...[0, 0, 0, 0], // empty
      ...[64, 32, 16, 64],
    ]);
    unpremultiply(frame.buffer);
    expect([...frame]).toEqual([
      ...[0, 0, 255, 128],
      ...[10, 20, 30, 255],
      ...[0, 0, 0, 0],
      ...[255, 128, 64, 64],
    ]);
  });
});

describe("windowFor", () => {
  const display = (width: number, height: number, scaleFactor = 1) => ({
    size: { width, height },
    scaleFactor,
  });

  it("is as big as the frame, whatever the display", () => {
    expect(windowFor(HD, [display(1366, 768)], "linux")).toEqual({
      ...HD,
      scale: 1,
    });
    expect(windowFor(HD, [display(1920, 1080)], "win32").scale).toBe(1);
  });

  it("avoids a display's exact size on Linux", () => {
    for (const d of [display(1920, 1080), display(960, 540, 2)]) {
      const { width, height, scale } = windowFor(HD, [d], "linux");
      expect(scale).toBeGreaterThan(1);
      expect({ width: width * scale, height: height * scale }).toEqual(HD);
    }
  });
});

describe("ndi options", () => {
  it("only takes known values", () => {
    expect(cleanOptions({ fps: 1000 })).toEqual({
      transparent: false,
      fps: 30,
    });
    expect(cleanOptions({ fps: 50, transparent: true })).toEqual({
      transparent: true,
      fps: 50,
    });
  });

  it("remembers them per output", () => {
    saveNdiOptions("2", { transparent: true, fps: 60 });
    expect(getNdiOptions("2")).toEqual({ transparent: true, fps: 60 });
    expect(getNdiOptions("1")).toEqual({ transparent: false, fps: 30 });
  });

  it("names the source after the output", () => {
    expect(ndiSourceName("Main")).toBe("TheOpenPresenter - Main");
    expect(ndiSourceName(" Stage (left)\n")).toBe(
      "TheOpenPresenter - Stage left",
    );
    expect(ndiSourceName("")).toBe("TheOpenPresenter");
  });

  it("keeps the page's own params", () => {
    const url = "http://localhost:5678/render/org/project?renderer=1";
    expect(ndiPageUrl(url, { transparent: true, fps: 30 })).toBe(
      `${url}&ndi=1&transparent=1`,
    );
    expect(ndiPageUrl(url, { transparent: false, fps: 30 })).toBe(
      `${url}&ndi=1`,
    );
  });
});
