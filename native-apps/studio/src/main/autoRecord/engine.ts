import { type ChildProcess, spawn } from "child_process";
import { existsSync, readdirSync } from "fs";
import { join } from "path";
import { createInterface } from "readline";

import type { AudioChannel } from "../audio/setup";
import type { ScreenSource } from "../screens/config";
import { type AutoRecordRule, samePlace, sameSource } from "./rules";
import type { RunningTake } from "./server";

/**
 * Records with each device whatever its rules match, one take at a time. A
 * helper stops when its stdin closes; `audio upload` then sends the rest.
 */

export type Server = { source: ScreenSource; base: string; label: string };

export type Deps = {
  helperPath: () => string;
  outDir: () => string;
  servers: () => Promise<Server[]>;
  runningTakes: (base: string) => Promise<RunningTake[]>;
  registerSource: (
    base: string,
    projectId: string,
    deviceKey: string,
    label: string,
  ) => Promise<string>;
  rules: () => AutoRecordRule[];
  deviceKey: (deviceId: string) => string;
  hold: (deviceId: string, reason: string) => void;
  levels: (deviceId: string, peaks: number[]) => void;
  release: (deviceId: string) => void;
  log: (level: "info" | "warn" | "error", ...args: unknown[]) => void;
  onChange: () => void;
};

export type DeviceStatus = {
  deviceId: string;
  state: "starting" | "recording" | "waiting" | "error";
  projectId: string;
  projectName: string;
  serverLabel: string;
  since: number;
  message: string | null;
};

type Wanted = { key: string; take: RunningTake; server: Server };

type Recording = {
  deviceId: string;
  deviceName: string;
  key: string;
  child: ChildProcess | null;
  dir: string | null;
  stopped: boolean;
  released: boolean;
  status: DeviceStatus;
};

const RETRY_MS = 5000;
/** Someone may turn the device back on in the project */
const SKIP_MS = 60_000;
const UPLOADS_AT_ONCE = 3;
const UPLOAD_AGAIN_MS = 60_000;
/** Long enough to finish the files and the piece being sent */
const KILL_AFTER_MS = 15_000;
const NOT_RECORDING = "isn't recording, or this device is turned off";
const REMOVED = "was removed";

/** As the helper reads it: `1=Vocals,17+18=Main` */
export const channelSpec = (channels: AudioChannel[]): string =>
  channels
    .filter((c) => c.record)
    .map((c) => {
      const label = c.label.replace(/[,\n\r]/g, " ").trim();
      return c.channels.join("+") + (label ? `=${label}` : "");
    })
    .join(",");

/** The server takes 100 characters */
const shorten = (text: string) => Array.from(text).slice(0, 100).join("");

export class AutoRecorder {
  private recordings = new Map<string, Recording>();
  /** Still saving or sending, so the device may not be free yet */
  private finishing = new Set<ChildProcess>();
  private known = new Map<string, RunningTake[]>();
  private problems = new Map<string, string>();
  private credentials = new Map<string, string>();
  /** Takes the device is turned off for, until when */
  private skipped = new Map<string, number>();
  /** Stopped, and not saved yet */
  private saving = new Set<string>();
  private uploads: string[] = [];
  private uploading = new Map<string, ChildProcess>();
  /** Each gets one more go, as a new secret may have cut it off */
  private retried = new Set<string>();
  private busyDirs = new Set<string>();
  private closed = false;

  constructor(private deps: Deps) {}

  status(): { devices: DeviceStatus[]; problems: string[] } {
    return {
      devices: [...this.recordings.values()].map((r) => r.status),
      problems: [...this.problems.values()],
    };
  }

  async wanted(): Promise<Map<string, Wanted & { rule: AutoRecordRule }>> {
    const rules = this.deps.rules();
    const result = new Map<string, Wanted & { rule: AutoRecordRule }>();
    if (rules.length === 0) return result;
    const servers = await this.deps.servers();
    await Promise.all(
      servers.map(async (server) => {
        try {
          this.known.set(
            server.base,
            await this.deps.runningTakes(server.base),
          );
          this.problems.delete(server.base);
        } catch (err) {
          // Carries on with what it knew: a blip mustn't stop a recording
          this.problems.set(server.base, `${server.label}: ${message(err)}`);
        }
      }),
    );
    const takes: (Wanted & { order: number })[] = [];
    const now = new Date().toISOString();
    servers.forEach((server, order) => {
      for (const take of this.known.get(server.base) ?? []) {
        // Ends on time even when the server can't be reached
        if (take.stopsAt && take.stopsAt <= now) continue;
        takes.push({ key: `${server.base}|${take.id}`, take, server, order });
      }
    });
    // A synced take is on both servers: this computer's comes first
    takes.sort(
      (a, b) =>
        a.take.startedAt.localeCompare(b.take.startedAt) ||
        a.take.id.localeCompare(b.take.id) ||
        a.order - b.order,
    );
    for (const want of takes) {
      for (const rule of rules) {
        if (!result.has(rule.what.deviceId) && matches(rule, want)) {
          const { order: _, ...wanted } = want;
          result.set(rule.what.deviceId, { ...wanted, rule });
        }
      }
    }
    return result;
  }

  /** Adds the device to the project before it records, like a camera's Connect */
  async register(
    base: string,
    projectId: string,
    deviceId: string,
    deviceName: string,
  ): Promise<string> {
    const key = `${base}|${projectId}|${deviceId}`;
    const credential =
      this.credentials.get(key) ??
      (await this.deps.registerSource(
        base,
        projectId,
        this.deps.deviceKey(deviceId),
        shorten(deviceName),
      ));
    this.credentials.set(key, credential);
    return credential.split(":")[0]!;
  }

  /** Its id on that server, once it's been added */
  sourceId(base: string, projectId: string, deviceId: string): string | null {
    return (
      this.credentials.get(`${base}|${projectId}|${deviceId}`)?.split(":")[0] ??
      null
    );
  }

  private chain: Promise<void> = Promise.resolve();

  /** One at a time, so a device is never started twice */
  tick(): Promise<void> {
    const next = this.chain.then(() => this.check());
    this.chain = next.catch(() => {});
    return next;
  }

  private async check(): Promise<void> {
    if (this.closed) return;
    const wanted = await this.wanted();
    for (const recording of [...this.recordings.values()]) {
      if (wanted.get(recording.deviceId)?.key !== recording.key) {
        this.stop(recording);
      }
    }
    for (const [deviceId, want] of wanted) {
      if (
        this.recordings.has(deviceId) ||
        this.saving.has(deviceId) ||
        (this.skipped.get(want.key) ?? 0) > Date.now()
      ) {
        continue;
      }
      await this.start(want.rule, want);
    }
    for (const [key, until] of this.skipped) {
      if (until <= Date.now()) this.skipped.delete(key);
    }
    this.deps.onChange();
  }

  private async start(rule: AutoRecordRule, want: Wanted) {
    const { deviceId, deviceName } = rule.what;
    const recording: Recording = {
      deviceId,
      deviceName,
      key: want.key,
      child: null,
      dir: null,
      stopped: false,
      released: false,
      status: {
        deviceId,
        state: "starting",
        projectId: want.take.project.id,
        projectName: want.take.project.name,
        serverLabel: want.server.label,
        since: Date.now(),
        message: null,
      },
    };
    this.recordings.set(deviceId, recording);
    this.deps.hold(deviceId, `Recording for ${want.take.project.name}`);
    this.deps.onChange();

    const credentialKey = `${want.server.base}|${want.take.project.id}|${deviceId}`;
    let credential = this.credentials.get(credentialKey);
    try {
      credential ??= await this.deps.registerSource(
        want.server.base,
        want.take.project.id,
        this.deps.deviceKey(deviceId),
        shorten(deviceName),
      );
      this.credentials.set(credentialKey, credential);
    } catch (err) {
      this.fail(recording, `Couldn't join the recording: ${message(err)}`);
      return;
    }
    if (recording.stopped || this.closed) {
      this.finish(recording);
      return;
    }

    const spec = channelSpec(rule.what.channels);
    const args = [
      "audio",
      "record",
      "--device",
      deviceId,
      "--server",
      want.server.base,
      "--out",
      this.deps.outDir(),
      "--json",
      ...(spec ? ["--channels", spec] : []),
    ];
    const child = spawn(this.deps.helperPath(), args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: { ...process.env, TOP_CAPTURE_CREDENTIAL: credential },
    });
    recording.child = child;
    this.finishing.add(child);
    child.stdin!.on("error", () => {});
    let lastError = "";

    createInterface({ input: child.stdout! }).on("line", (line) => {
      let event: {
        event?: string;
        dir?: string;
        reason?: string;
        peaks?: number[];
      };
      try {
        event = JSON.parse(line);
      } catch {
        this.deps.log("info", "[auto-record]", line);
        return;
      }
      if (event.event === "levels" && Array.isArray(event.peaks)) {
        this.deps.levels(recording.deviceId, event.peaks);
      } else if (event.event === "started" && event.dir) {
        recording.dir = event.dir;
        this.busyDirs.add(event.dir);
        this.update(recording, "recording", null);
      } else if (event.event === "recording") {
        if (recording.status.state !== "recording") {
          this.update(recording, "recording", null);
        }
      } else if (event.event === "waiting") {
        this.update(recording, "waiting", event.reason ?? null);
      } else if (event.event === "noSignal") {
        this.update(recording, "recording", "Every channel is silent");
      } else if (event.event === "saved") {
        this.letGo(recording);
      }
    });
    createInterface({ input: child.stderr! }).on("line", (line) => {
      lastError = line;
      this.deps.log("info", "[auto-record]", line);
    });

    const onExit = (detail: unknown) => {
      if (!this.finishing.delete(child)) return;
      if (recording.dir) {
        this.busyDirs.delete(recording.dir);
        this.queueUpload(recording.dir);
      }
      if (recording.stopped || this.closed) {
        this.finish(recording);
        return;
      }
      this.deps.log("warn", "[auto-record] helper stopped:", detail, lastError);
      if (lastError.includes(NOT_RECORDING)) {
        this.skipped.set(recording.key, Date.now() + SKIP_MS);
        this.finish(recording);
        return;
      }
      if (lastError.includes(REMOVED)) this.credentials.delete(credentialKey);
      this.fail(recording, lastError || "The recording stopped");
    };
    child.on("exit", (code) => onExit(`code ${code}`));
    child.on("error", onExit);
  }

  private update(
    recording: Recording,
    state: DeviceStatus["state"],
    text: string | null,
  ) {
    recording.status = { ...recording.status, state, message: text };
    this.deps.onChange();
  }

  /** Tries again after a while, unless the take is over by then */
  private fail(recording: Recording, text: string) {
    this.update(recording, "error", text);
    this.letGo(recording);
    setTimeout(() => {
      if (this.recordings.get(recording.deviceId) === recording) {
        this.recordings.delete(recording.deviceId);
        this.deps.onChange();
      }
    }, RETRY_MS);
  }

  private letGo(recording: Recording) {
    if (recording.released) return;
    recording.released = true;
    this.saving.delete(recording.deviceId);
    this.deps.release(recording.deviceId);
  }

  private finish(recording: Recording) {
    this.letGo(recording);
    if (this.recordings.get(recording.deviceId) === recording) {
      this.recordings.delete(recording.deviceId);
    }
    this.deps.onChange();
  }

  private stop(recording: Recording) {
    if (recording.stopped) return;
    recording.stopped = true;
    // The device is free again once it says it saved
    this.recordings.delete(recording.deviceId);
    const child = recording.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      this.letGo(recording);
      return;
    }
    this.saving.add(recording.deviceId);
    child.stdin!.end();
    const kill = setTimeout(() => child.kill("SIGKILL"), KILL_AFTER_MS);
    child.once("exit", () => clearTimeout(kill));
  }

  /** Recordings that weren't all sent, eg. when the app closed */
  resumeUploads() {
    const out = this.deps.outDir();
    if (!existsSync(out)) return;
    for (const entry of readdirSync(out, { withFileTypes: true })) {
      const dir = join(out, entry.name);
      if (entry.isDirectory() && existsSync(join(dir, "upload.json"))) {
        this.queueUpload(dir);
      }
    }
  }

  private queueUpload(dir: string) {
    if (this.closed || this.uploads.includes(dir) || this.uploading.has(dir)) {
      return;
    }
    if (!existsSync(join(dir, "upload.json"))) return;
    this.uploads.push(dir);
    this.nextUpload();
  }

  /** A few at once: one server being away mustn't hold up the others */
  private nextUpload() {
    while (!this.closed && this.uploading.size < UPLOADS_AT_ONCE) {
      const dir = this.uploads.find((d) => !this.busyDirs.has(d));
      if (!dir) return;
      this.uploads = this.uploads.filter((d) => d !== dir);
      this.upload(dir);
    }
  }

  private upload(dir: string) {
    const child = spawn(
      this.deps.helperPath(),
      ["audio", "upload", dir, "--json"],
      { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
    this.uploading.set(dir, child);
    child.stdin!.on("error", () => {});
    const log = (line: string) => this.deps.log("info", "[auto-record]", line);
    createInterface({ input: child.stdout! }).on("line", log);
    createInterface({ input: child.stderr! }).on("line", log);
    const done = () => {
      if (this.uploading.get(dir) !== child) return;
      this.uploading.delete(dir);
      if (!this.closed && !this.retried.has(dir)) {
        this.retried.add(dir);
        setTimeout(() => this.queueUpload(dir), UPLOAD_AGAIN_MS).unref?.();
      }
      this.nextUpload();
    };
    child.on("exit", done);
    child.on("error", done);
  }

  async close(): Promise<void> {
    this.closed = true;
    const children = [...this.finishing, ...this.uploading.values()];
    for (const recording of this.recordings.values()) recording.stopped = true;
    await Promise.all(
      children.map(
        (child) =>
          new Promise<void>((resolve) => {
            if (child.exitCode !== null || child.signalCode !== null) {
              resolve();
              return;
            }
            const kill = setTimeout(() => child.kill("SIGKILL"), 5000);
            child.once("exit", () => {
              clearTimeout(kill);
              resolve();
            });
            child.stdin?.end();
          }),
      ),
    );
  }
}

const matches = (rule: AutoRecordRule, want: Wanted): boolean => {
  const { scope } = rule;
  const project = want.take.project;
  if (scope.kind === "all") return true;
  // Its id is another on the server it syncs with
  if (scope.kind === "project") {
    return (
      sameSource(scope.source, want.server.source) &&
      project.id === scope.projectId
    );
  }
  const here = { source: want.server.source, slug: project.organization.slug };
  if (!scope.places.some((place) => samePlace(place, here))) return false;
  return (
    scope.kind === "organization" || project.categoryId === scope.categoryId
  );
};

const message = (err: unknown) =>
  err instanceof Error ? err.message : String(err);
