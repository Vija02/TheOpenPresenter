import { describe, expect, it } from "vitest";

import { autoCamera } from "./autoView";

const camera = (id: string, ...parts: [number, number][]) => ({
  id,
  parts: parts.map(([start, end]) => ({ start, end })),
});

describe("autoCamera", () => {
  const stage = camera("stage", [100, 200], [250, 400]);

  it("is the slides until the camera has a picture, and after its last", () => {
    expect(autoCamera([stage], null, null)).toBe(null);
    expect(autoCamera([stage], null, 50)).toBe(null);
    expect(autoCamera([stage], null, 100)).toBe("stage");
    expect(autoCamera([stage], "stage", 400)).toBe(null);
  });

  it("stays on the camera through a gap", () => {
    expect(autoCamera([stage], "stage", 220)).toBe("stage");
  });

  it("goes back to the slides when seeking to before it", () => {
    expect(autoCamera([stage], "stage", 20)).toBe(null);
  });

  it("isn't taken over by a camera that arrives later", () => {
    const front = camera("front", [90, 500]);
    expect(autoCamera([front, stage], "stage", 150)).toBe("stage");
    expect(autoCamera([front, stage], "stage", 450)).toBe("front");
  });

  it("waits on a camera that's still uploading", () => {
    expect(autoCamera([{ ...stage, waiting: true }], "stage", 450)).toBe(
      "stage",
    );
  });
});
