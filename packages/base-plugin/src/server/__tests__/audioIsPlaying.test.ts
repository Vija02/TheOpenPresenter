import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

import { setAudioIsPlaying } from "../audioIsPlaying";

const setup = () => {
  const doc = new Y.Doc();
  const map = doc.getMap<any>("renderer");
  const onUpdate = vi.fn();
  doc.on("update", onUpdate);
  return { map, onUpdate };
};

describe("setAudioIsPlaying", () => {
  it("writes only when the value changes", () => {
    const { map, onUpdate } = setup();

    setAudioIsPlaying(map, true);
    setAudioIsPlaying(map, true);
    expect(map.get("__audioIsPlaying")).toBe(true);
    expect(onUpdate).toHaveBeenCalledTimes(1);

    setAudioIsPlaying(map, false);
    setAudioIsPlaying(map, false);
    expect(map.get("__audioIsPlaying")).toBe(false);
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });

  it("treats a missing flag as not playing", () => {
    const { map, onUpdate } = setup();

    setAudioIsPlaying(map, false);
    setAudioIsPlaying(map, undefined);
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
