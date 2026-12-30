import {
  BrowserWindow,
  type ProcessMetric,
  type SystemMemoryInfo,
  type WebContents,
  app,
} from "electron";

import { captureEvent } from "./analytics";
import { logShell } from "./log";

const SAMPLE_MS = 30_000;
const REPORT_MS = 5 * 60_000;

type WindowKind = "output" | "control" | "other";
type OpenWindow = {
  id: number;
  pid: number;
  kind: WindowKind;
  ndi?: boolean;
};

type WindowSample = {
  startedAt: number;
  kind: WindowKind;
  mb: number;
  peakMb: number;
  ageMinutes: number;
};

type MemorySample = {
  at: number;
  totals: Record<string, number | null>;
  windows: Map<number, WindowSample>;
};

const toMb = (kb: number) => Math.round(kb / 1024);

// Windows shrinks the working set when RAM is short, so private bytes are truer
const usedKb = ({ memory }: ProcessMetric) =>
  memory.privateBytes ?? memory.workingSetSize;

function availableKb(system: SystemMemoryInfo): number {
  if (process.platform === "linux") return system.available ?? system.free;
  if (process.platform === "darwin") {
    return system.free + (system.fileBacked ?? 0) + (system.purgeable ?? 0);
  }
  return system.free;
}

export function windowKind(url: string): WindowKind {
  try {
    const { pathname } = new URL(url);
    if (pathname.startsWith("/render/")) return "output";
    if (pathname.startsWith("/app/")) return "control";
  } catch {
    // Not loaded yet
  }
  return "other";
}

export function summarize(
  metrics: ProcessMetric[],
  open: OpenWindow[],
  system: SystemMemoryInfo,
  previous: MemorySample | null = null,
  now = Date.now(),
): MemorySample {
  const byPid = new Map(metrics.map((metric) => [metric.pid, metric]));
  const windows = new Map<number, WindowSample>();
  for (const { id, pid, kind } of open) {
    const metric = byPid.get(pid);
    if (!metric) continue;
    const mb = toMb(usedKb(metric));
    const before = previous?.windows.get(id);
    const sameProcess = before?.startedAt === metric.creationTime;
    windows.set(id, {
      kind,
      startedAt: metric.creationTime,
      mb,
      // Not peakWorkingSetSize: it only counts RAM, so can be below `mb`
      peakMb: sameProcess ? Math.max(before.peakMb, mb) : mb,
      ageMinutes: Math.round((now - metric.creationTime) / 60_000),
    });
  }

  const largest = (kind: WindowKind) =>
    [...windows.values()]
      .filter((win) => win.kind === kind)
      .sort((a, b) => b.mb - a.mb)[0];
  const output = largest("output");
  const control = largest("control");
  const gpu = metrics.find((metric) => metric.type === "GPU");

  return {
    at: now,
    windows,
    totals: {
      computer_total_mb: toMb(system.total),
      computer_available_mb: toMb(availableKb(system)),
      swap_free_mb:
        system.swapFree === undefined ? null : toMb(system.swapFree),
      studio_mb: toMb(metrics.reduce((sum, m) => sum + usedKb(m), 0)),
      gpu_mb: gpu ? toMb(usedKb(gpu)) : null,
      output_mb: output?.mb ?? null,
      output_age_minutes: output?.ageMinutes ?? null,
      control_mb: control?.mb ?? null,
      control_age_minutes: control?.ageMinutes ?? null,
      outputs_open: open.filter((win) => win.kind === "output" && !win.ndi)
        .length,
      ndi_outputs_open: open.filter((win) => win.kind === "output" && win.ndi)
        .length,
    },
  };
}

let last: MemorySample | null = null;
let failed = false;

function sample(userWindows: () => BrowserWindow[]): void {
  try {
    const visible = new Set(userWindows());
    const open = BrowserWindow.getAllWindows()
      .filter((win) => !win.isDestroyed())
      .map((win) => ({
        id: win.webContents.id,
        pid: win.webContents.getOSProcessId(),
        kind: windowKind(win.webContents.getURL()),
        ndi: !visible.has(win),
      }));
    last = summarize(
      app.getAppMetrics(),
      open,
      process.getSystemMemoryInfo(),
      last,
    );
    failed = false;
  } catch (err) {
    if (!failed) logShell("error", "[memory] could not read memory use:", err);
    failed = true;
  }
}

/** From the last sample: a dead process can't be measured. */
export function memoryBeforeCrash(
  contents?: WebContents,
): Record<string, number | null> {
  if (!last) return {};
  const win = contents && last.windows.get(contents.id);
  return {
    ...last.totals,
    ...(win && {
      crashed_window_mb: win.mb,
      crashed_window_peak_mb: win.peakMb,
      crashed_window_age_minutes: win.ageMinutes,
    }),
    memory_sample_age_seconds: Math.round((Date.now() - last.at) / 1000),
  };
}

export function setupMemoryReporting(userWindows: () => BrowserWindow[]): void {
  sample(userWindows);
  setInterval(() => sample(userWindows), SAMPLE_MS).unref?.();
  setInterval(() => {
    // Only while the app is in use, not idling in the tray
    if (last && (last.totals.output_mb || last.totals.control_mb)) {
      captureEvent("studio_memory", last.totals);
    }
  }, REPORT_MS).unref?.();
}
