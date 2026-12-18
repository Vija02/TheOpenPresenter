import { describe, expect, it } from "vitest";

import { withoutIpcPrefix } from "../audio";

describe("withoutIpcPrefix", () => {
  it("keeps only what Studio said", () => {
    const err = new Error(
      "Error invoking remote method 'audio:monitor-start': Error: Allow it, then try again.",
    );
    expect(withoutIpcPrefix(err).message).toBe("Allow it, then try again.");
    expect(withoutIpcPrefix(new Error("Plain")).message).toBe("Plain");
  });
});
