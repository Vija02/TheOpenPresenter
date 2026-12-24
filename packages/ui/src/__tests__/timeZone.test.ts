import { describe, expect, it } from "vitest";

import { timeZoneOptions } from "../components/ui/timeZone";

describe("timeZoneOptions", () => {
  it("lists zones west to east, with UTC", () => {
    const values = timeZoneOptions().map((o) => o.value);
    expect(values).toContain("UTC");
    expect(values.indexOf("America/New_York")).toBeLessThan(
      values.indexOf("Asia/Tokyo"),
    );
  });

  it("keeps the current zone when the browser doesn't list it, once", () => {
    const values = timeZoneOptions("Etc/GMT+3").map((o) => o.value);
    expect(values.filter((v) => v === "Etc/GMT+3")).toHaveLength(1);
    expect(
      timeZoneOptions("Asia/Tokyo").filter((o) => o.value === "Asia/Tokyo"),
    ).toHaveLength(1);
  });
});
