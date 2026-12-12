import { describe, expect, it } from "vitest";

import { splitLineEdges } from "../columns";

describe("splitLineEdges", () => {
  it("keeps the spaces at both ends out of the words", () => {
    expect(splitLineEdges([{ text: "  Amazing grace ", role: null }])).toEqual({
      lead: "  ",
      words: [{ text: "Amazing grace", role: null }],
      trail: " ",
    });
  });

  it("trims across spans that hold only spaces", () => {
    const { lead, words, trail } = splitLineEdges([
      { text: " ", role: null },
      { text: "  Amazing grace  ", role: "x" },
      { text: " ", role: null },
    ]);
    expect(lead).toBe("   ");
    expect(words).toEqual([{ text: "Amazing grace", role: "x" }]);
    expect(trail).toBe("   ");
  });

  it("leaves no words on a line of spaces", () => {
    expect(splitLineEdges([{ text: "   ", role: null }])).toEqual({
      lead: "   ",
      words: [],
      trail: "",
    });
  });

  it("stops at an annotated span", () => {
    const chord = { text: "", role: null, above: { text: "G", role: null } };
    const { words, trail } = splitLineEdges([
      { text: "grace ", role: null },
      chord,
    ]);
    expect(words).toEqual([{ text: "grace ", role: null }, chord]);
    expect(trail).toBe("");
  });
});
