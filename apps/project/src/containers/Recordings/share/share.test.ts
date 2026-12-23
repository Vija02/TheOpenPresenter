import { describe, expect, it } from "vitest";

import { momentLink } from "./share";

describe("momentLink", () => {
  it("keeps the page's other settings", () => {
    expect(
      momentLink("https://x.test/r?recording=r1&output=2&t=5", 1234.6),
    ).toBe("https://x.test/r?recording=r1&output=2&t=1235");
  });

  it("starts from the beginning without a time", () => {
    expect(momentLink("https://x.test/r?recording=r1&t=5", null)).toBe(
      "https://x.test/r?recording=r1",
    );
  });
});
