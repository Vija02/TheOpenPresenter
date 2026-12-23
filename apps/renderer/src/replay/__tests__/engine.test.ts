import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { type ReplayData, documentAt, outputsOf, playUntil } from "../engine";

const recording = (): ReplayData => {
  const doc = new Y.Doc();
  doc.getMap().set("slide", "intro");
  const checkpoint = Y.encodeStateAsUpdate(doc);
  const updates: ReplayData["updates"] = [];
  doc.on("update", (update: Uint8Array) =>
    updates.push({ at: 1000 * (updates.length + 1), author: null, update }),
  );
  doc.getMap().set("slide", "song 1");
  doc.getMap().set("slide", "song 2");
  doc.getMap().set("slide", "outro");
  return { checkpoint, updates };
};

describe("replay engine", () => {
  it("rebuilds the document at any moment", () => {
    const data = recording();
    expect(documentAt(data, 0).doc.getMap().get("slide")).toBe("intro");
    expect(documentAt(data, 2000).doc.getMap().get("slide")).toBe("song 2");
    expect(documentAt(data, 2500).cursor).toBe(2);
    expect(documentAt(data, 9999).doc.getMap().get("slide")).toBe("outro");
  });

  it("plays forward from a cursor", () => {
    const data = recording();
    const { doc, cursor } = documentAt(data, 1000);
    const next = playUntil(data, doc, cursor, 2999);
    expect(next).toBe(2);
    expect(doc.getMap().get("slide")).toBe("song 2");
    expect(playUntil(data, doc, next, 2999)).toBe(2);
    playUntil(data, doc, next, 3000);
    expect(doc.getMap().get("slide")).toBe("outro");
  });

  it("lists the outputs the remote offers", () => {
    const old = new Y.Doc();
    (old.getMap().set("renderer", new Y.Map()) as Y.Map<unknown>).set(
      "1",
      new Y.Map(),
    );
    expect(outputsOf(old)).toEqual([
      { id: "1", name: "Main", programId: "1" },
      { id: "2", name: "Confidence monitor", programId: "1" },
    ]);
  });
});
