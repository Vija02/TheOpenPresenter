import { type ChildProcess, execFile, spawn } from "child_process";
import type { WebContents } from "electron";
import { createInterface } from "readline";

import { HelperClient } from "../runtime/helper";
import { logShell } from "../shell/log";
import type { AudioDevice } from "./setup";

/** A helper process of its own: remote access failing can't touch audio */

const RESTART_MS = 2000;
/** For a driver that hangs instead of letting go */
const KILL_AFTER_MS = 3000;

export type MonitorEvent =
  | { event: "opened"; channels: number }
  | { event: "levels"; peaks: number[] }
  | { event: "waiting"; reason: string }
  | { event: "busy"; reason: string };

export const listAudioDevices = (): Promise<AudioDevice[]> =>
  new Promise((resolve, reject) => {
    execFile(
      HelperClient.binaryPath(),
      ["audio", "devices", "--json"],
      { timeout: 15_000, windowsHide: true },
      (err, stdout) => {
        try {
          if (err) throw err;
          resolve(JSON.parse(stdout) as AudioDevice[]);
        } catch (e) {
          logShell("error", "[audio] couldn't list devices:", e);
          reject(new Error("Couldn't look for audio devices."));
        }
      },
    );
  });

const send = (page: WebContents, event: MonitorEvent) => {
  if (!page.isDestroyed()) page.send("audio:monitor", event);
};

type Monitor = {
  deviceId: string;
  page: WebContents;
  child: ChildProcess | null;
  timer?: NodeJS.Timeout;
  stopped: boolean;
};

// By page. Opening a device twice fails with some drivers, so pages that want
// the same one take turns: the last to ask gets it, and gives it back after
const monitors = new Map<number, Monitor>();
const displaced = new Map<number, { page: WebContents; deviceId: string }>();
/** Recording, which comes before showing levels. By device, why */
const held = new Map<string, string>();

const giveWay = (deviceId: string, event: MonitorEvent) => {
  for (const other of monitors.values()) {
    if (other.deviceId !== deviceId) continue;
    release(other.page);
    displaced.set(other.page.id, { page: other.page, deviceId });
    send(other.page, event);
  }
};

export const holdDevice = (deviceId: string, reason: string) => {
  held.set(deviceId, reason);
  const waiting = [...displaced.values()].filter(
    (d) => d.deviceId === deviceId,
  );
  giveWay(deviceId, { event: "busy", reason });
  for (const { page } of waiting) send(page, { event: "busy", reason });
};

export const shareLevels = (deviceId: string, peaks: number[]) => {
  if (!held.has(deviceId)) return;
  for (const { page, deviceId: wanted } of displaced.values()) {
    if (wanted === deviceId) send(page, { event: "levels", peaks });
  }
};

export const releaseDevice = (deviceId: string) => {
  if (held.delete(deviceId)) handBack(deviceId);
};

export const startMonitor = (page: WebContents, deviceId: string) => {
  const previous = monitors.get(page.id)?.deviceId;
  release(page);
  const reason = held.get(deviceId);
  if (reason) {
    displaced.set(page.id, { page, deviceId });
    send(page, { event: "busy", reason });
    if (previous && previous !== deviceId) handBack(previous);
    return;
  }
  giveWay(deviceId, {
    event: "waiting",
    reason: "Another window is using this device",
  });
  const monitor: Monitor = { deviceId, page, child: null, stopped: false };
  monitors.set(page.id, monitor);
  run(monitor);
  if (previous && previous !== deviceId) handBack(previous);
};

export const stopMonitor = (page: WebContents) => {
  const deviceId = monitors.get(page.id)?.deviceId;
  release(page);
  if (deviceId) handBack(deviceId);
};

/** To the window that most recently lost it */
const handBack = (deviceId: string) => {
  const next = [...displaced.values()]
    .reverse()
    .find((d) => d.deviceId === deviceId && !d.page.isDestroyed());
  if (next) startMonitor(next.page, deviceId);
};

const release = (page: WebContents) => {
  displaced.delete(page.id);
  const monitor = monitors.get(page.id);
  if (!monitor) return;
  monitors.delete(page.id);
  monitor.stopped = true;
  clearTimeout(monitor.timer);
  const child = monitor.child;
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  // Lets go of the device properly, which some drivers need
  child.stdin?.end();
  const kill = setTimeout(() => child.kill("SIGKILL"), KILL_AFTER_MS);
  child.once("exit", () => clearTimeout(kill));
};

const run = (monitor: Monitor) => {
  const { page, deviceId } = monitor;
  const child = spawn(
    HelperClient.binaryPath(),
    ["audio", "monitor", "--device", deviceId],
    { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
  );
  monitor.child = child;
  const tell = (event: MonitorEvent) => {
    if (!monitor.stopped) send(page, event);
  };

  createInterface({ input: child.stdout! }).on("line", (line) => {
    try {
      tell(JSON.parse(line) as MonitorEvent);
    } catch {
      logShell("warn", "[audio] unparseable line:", line);
    }
  });
  createInterface({ input: child.stderr! }).on("line", (line) =>
    logShell("info", "[audio]", line),
  );
  child.stdin!.on("error", () => {});

  let gone = false;
  const onGone = (detail: unknown) => {
    if (gone || monitor.stopped) return;
    gone = true;
    logShell("error", "[audio] monitor stopped:", detail);
    tell({ event: "waiting", reason: "Couldn't listen to this device" });
    monitor.timer = setTimeout(() => run(monitor), RESTART_MS);
  };
  child.on("exit", (code) => onGone(`code ${code}`));
  child.on("error", onGone);
};
