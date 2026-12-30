import type { ProcessMetric, SystemMemoryInfo } from "electron";
import { describe, expect, it } from "vitest";

import { summarize, windowKind } from "../src/main/shell/memory";

const MB = 1024;
const NOW = 10 * 60 * 60_000;

const metric = (
  pid: number,
  type: ProcessMetric["type"],
  mb: number,
  extra: { privateMb?: number; startedMinutesAgo?: number } = {},
) =>
  ({
    pid,
    type,
    creationTime: NOW - (extra.startedMinutesAgo ?? 0) * 60_000,
    memory: {
      workingSetSize: mb * MB,
      peakWorkingSetSize: mb * MB,
      ...(extra.privateMb && { privateBytes: extra.privateMb * MB }),
    },
  }) as ProcessMetric;

const system = {
  total: 8000 * MB,
  free: 500 * MB,
  available: 500 * MB,
} as SystemMemoryInfo;

describe("memory summary", () => {
  it("reports each kind of window, and the biggest output", () => {
    const { totals, windows } = summarize(
      [
        metric(1, "Browser", 100),
        metric(2, "Tab", 300, { startedMinutesAgo: 240 }),
        metric(3, "Tab", 900, { startedMinutesAgo: 60 }),
        metric(4, "Tab", 400),
        metric(5, "GPU", 200),
        metric(6, "Tab", 100),
      ],
      [
        { id: 10, pid: 2, kind: "control" },
        { id: 11, pid: 3, kind: "output" },
        { id: 12, pid: 4, kind: "output" },
        { id: 13, pid: 6, kind: "output", ndi: true },
      ],
      system,
      null,
      NOW,
    );

    expect(totals).toMatchObject({
      computer_total_mb: 8000,
      computer_available_mb: 500,
      studio_mb: 2000,
      gpu_mb: 200,
      output_mb: 900,
      output_age_minutes: 60,
      control_mb: 300,
      control_age_minutes: 240,
      outputs_open: 2,
      ndi_outputs_open: 1,
    });
    expect(windows.get(12)).toMatchObject({ mb: 400, peakMb: 400 });
  });

  it("prefers private bytes over the working set", () => {
    const { totals } = summarize(
      [metric(1, "Tab", 50, { privateMb: 3000 })],
      [{ id: 1, pid: 1, kind: "output" }],
      system,
      null,
      NOW,
    );
    expect(totals.output_mb).toBe(3000);
  });

  it("keeps a window's highest reading until its process is replaced", () => {
    const read = (
      privateMb: number,
      startedMinutesAgo: number,
      previous: ReturnType<typeof summarize> | null,
    ) =>
      summarize(
        [metric(1, "Tab", 50, { privateMb, startedMinutesAgo })],
        [{ id: 1, pid: 1, kind: "output" }],
        system,
        previous,
        NOW,
      );

    const high = read(3000, 60, null);
    const lower = read(1000, 60, high);
    expect(lower.windows.get(1)).toMatchObject({ mb: 1000, peakMb: 3000 });

    const restarted = read(200, 1, lower);
    expect(restarted.windows.get(1)).toMatchObject({ mb: 200, peakMb: 200 });
  });

  it("copes with a window whose process is gone", () => {
    const { totals, windows } = summarize(
      [],
      [{ id: 1, pid: 0, kind: "output" }],
      system,
      null,
      NOW,
    );
    expect(totals.output_mb).toBeNull();
    expect(windows.size).toBe(0);
  });

  it("tells windows apart by address", () => {
    expect(windowKind("https://a.com/render/church/service?x=1")).toBe(
      "output",
    );
    expect(windowKind("https://a.com/app/church/service")).toBe("control");
    expect(windowKind("https://a.com/o/church")).toBe("other");
    expect(windowKind("")).toBe("other");
  });
});
