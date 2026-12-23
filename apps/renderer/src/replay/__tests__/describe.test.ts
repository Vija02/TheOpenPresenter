import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { describeUpdates } from "../describe";
import type { ReplayData } from "../engine";

const map = (entries: Record<string, unknown>) => {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(entries)) m.set(k, v);
  return m;
};

/** A project with a Lyrics scene, recorded through a few typical moves */
const record = () => {
  const doc = new Y.Doc();
  const root = doc.getMap<unknown>();
  const data = new Y.Map<unknown>();
  const renderer = new Y.Map<unknown>();
  root.set("data", data);
  root.set("renderer", renderer);
  const songs = new Y.Array<unknown>();
  songs.push([map({ id: "song-1", title: "Amazing Grace" })]);
  data.set(
    "scene-1",
    map({
      type: "scene",
      name: "Worship",
      order: 1,
      children: map({
        "plugin-1": map({
          plugin: "lyrics-presenter",
          pluginData: map({ songs }),
        }),
      }),
    }),
  );
  const output = map({
    currentScene: null,
    overlay: null,
    children: new Y.Map(),
  });
  renderer.set("1", output);
  const checkpoint = Y.encodeStateAsUpdate(doc);

  const updates: ReplayData["updates"] = [];
  doc.on("update", (update: Uint8Array) =>
    updates.push({ at: 1000 * (updates.length + 1), author: "Ana", update }),
  );
  output.set("currentScene", "scene-1");
  const pluginState = map({ songId: null, currentIndex: null });
  (output.get("children") as Y.Map<unknown>).set(
    "scene-1",
    map({ "plugin-1": pluginState }),
  );
  pluginState.set("songId", "song-1");
  pluginState.set("currentIndex", 2);
  output.set("overlay", map({ type: "black" }));
  songs.push([map({ id: "song-2", title: "Oceans" })]);
  data.set("scene-2", map({ type: "scene", name: "Notices", order: 2 }));
  return { checkpoint, updates };
};

describe("describeUpdates", () => {
  it("puts each recorded move in words", () => {
    const labels = describeUpdates(record(), 0, {
      "lyrics-presenter": "Lyrics",
    }).activities.map((activities) =>
      activities.map((a) => `${a.kind}: ${a.label}`),
    );

    expect(labels).toEqual([
      ["screen: Showed Worship"],
      [],
      ["present: Lyrics: Amazing Grace"],
      ["present: Lyrics: slide 3"],
      ["screen: Black screen"],
      ["edit: Edited Lyrics in Worship"],
      ["scene: Added scene Notices"],
    ]);
  });

  it("only describes from the start of the window", () => {
    const result = describeUpdates(record(), 3500, {}).activities;
    expect(result.slice(0, 3).every((a) => a.length === 0)).toBe(true);
    expect(result[3]![0]!.label).toBe("Lyrics presenter: slide 3");
  });

  it("notes when an output shows another scene or song, not each slide", () => {
    expect(describeUpdates(record(), 0, {}).moments).toEqual([
      { at: 1000, programId: "1", title: "Worship" },
      { at: 3000, programId: "1", title: "Amazing Grace" },
    ]);
  });

  it("starts with what was already showing", () => {
    expect(describeUpdates(record(), 3500, {}).moments).toEqual([
      { at: 3500, programId: "1", title: "Amazing Grace" },
    ]);
  });
});
