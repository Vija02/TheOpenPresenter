import { randomUUID } from "crypto";
import { BrowserWindow, app, ipcMain, net, session } from "electron";
import { arch, release } from "os";

import { sameHost } from "../settings/host";
import { DEFAULT_CLOUD_URL, getSettings, store } from "../settings/store";
import { type LogLevel, setLogSink } from "./log";

/**
 * PostHog for the shell: events from main, and the config the shell's own
 * pages use to record. The web app records itself. Logs go to the cloud's
 * OTel collector, like the website's.
 */

declare const __TOP_ANALYTICS_KEY__: string | undefined;
declare const __TOP_ANALYTICS_HOST__: string | undefined;

const BUILD_KEY =
  typeof __TOP_ANALYTICS_KEY__ === "string" ? __TOP_ANALYTICS_KEY__ : "";
const BUILD_HOST =
  typeof __TOP_ANALYTICS_HOST__ === "string" ? __TOP_ANALYTICS_HOST__ : "";

export const ANALYTICS_HOST = (
  BUILD_HOST ||
  process.env.TOP_ANALYTICS_HOST ||
  "https://eu.i.posthog.com"
).replace(/\/+$/, "");

const FLUSH_MS = 10_000;
const MAX_QUEUE = 500;
const MAX_LOG_QUEUE = 2000;
const LOGS_PER_REQUEST = 500;
// Runtime output can be chatty; this bounds what one minute ships.
const MAX_RUNTIME_LINES_PER_MIN = 120;

type Identity = { deviceId: string; anonId: string; userId: string | null };

export type AnalyticsConfig = {
  enabled: boolean;
  key: string;
  host: string;
  distinctId: string;
  userId: string | null;
  properties: Record<string, unknown>;
};

function analyticsKey(): string {
  // Dev builds only send when asked, so local work stays out of the numbers.
  if (app.isPackaged) return BUILD_KEY;
  return process.env.TOP_ANALYTICS_DEV === "1"
    ? BUILD_KEY || process.env.TOP_ANALYTICS_KEY || ""
    : "";
}

/** Off for self-hosted servers, as in the phone app, and for e2e runs. */
export function analyticsEnabled(): boolean {
  if (!analyticsKey()) return false;
  if (process.env.TOP_ANALYTICS_DISABLED === "1") return false;
  if (process.env.TOP_E2E_NO_SINGLE_INSTANCE === "1") return false;
  return getSettings().mode !== "selfhosted";
}

let identity: Identity | null = null;

function getIdentity(): Identity {
  if (identity) return identity;
  const stored = store.get<Partial<Identity>>("analytics") ?? {};
  identity = {
    deviceId: stored.deviceId ?? randomUUID(),
    anonId: stored.anonId ?? randomUUID(),
    userId: stored.userId ?? null,
  };
  if (!stored.deviceId || !stored.anonId) store.set("analytics", identity);
  return identity;
}

function saveIdentity(next: Identity): void {
  identity = next;
  store.set("analytics", next);
}

export function analyticsDeviceId(): string {
  return getIdentity().deviceId;
}

function distinctId(): string {
  const id = getIdentity();
  return id.userId ?? id.anonId;
}

/** Sent with every event, from main and from the shell's pages. */
export function superProperties(): Record<string, unknown> {
  return {
    surface: "studio",
    deployment_env: app.isPackaged ? "studio" : "development",
    studio_version: app.getVersion(),
    studio_device_id: analyticsDeviceId(),
    studio_mode: getSettings().mode ?? "unset",
    $app_name: "TheOpenPresenter Studio",
    $app_version: app.getVersion(),
    $os: osName(),
    $os_version: release(),
    platform: process.platform,
    arch: arch(),
    electron_version: process.versions.electron,
  };
}

function osName(): string {
  switch (process.platform) {
    case "darwin":
      return "Mac OS X";
    case "win32":
      return "Windows";
    default:
      return "Linux";
  }
}

// -- Events -----------------------------------------------------------------

type QueuedEvent = {
  event: string;
  properties: Record<string, unknown>;
  timestamp: string;
  uuid: string;
};

let events: QueuedEvent[] = [];

export function captureEvent(
  event: string,
  properties: Record<string, unknown> = {},
): void {
  if (!analyticsEnabled()) return;
  events.push({
    event,
    properties: {
      ...superProperties(),
      ...properties,
      distinct_id: distinctId(),
      $lib: "studio-main",
      $process_person_profile: getIdentity().userId !== null,
    },
    timestamp: new Date().toISOString(),
    uuid: randomUUID(),
  });
  if (events.length > MAX_QUEUE) events = events.slice(-MAX_QUEUE);
}

/** PostHog error tracking format, so these group like web exceptions. */
export function captureException(
  error: unknown,
  extra: Record<string, unknown> = {},
): void {
  const err =
    error instanceof Error ? error : new Error(String(error ?? "Unknown"));
  captureEvent("$exception", {
    $exception_list: [
      {
        type: err.name || "Error",
        value: err.message,
        mechanism: { handled: extra.handled ?? false, synthetic: false },
        stacktrace: err.stack
          ? { type: "raw", frames: [], raw: err.stack }
          : undefined,
      },
    ],
    $exception_message: err.message,
    $exception_source: "studio-main",
    ...extra,
  });
}

// -- Logs (OTLP/HTTP JSON to the cloud's /otlp, as the website sends) --------

/** Unlike events, not tied to the PostHog key: they go to our own cloud. */
function logsEnabled(): boolean {
  if (!app.isPackaged && process.env.TOP_ANALYTICS_DEV !== "1") return false;
  if (process.env.TOP_ANALYTICS_DISABLED === "1") return false;
  return process.env.TOP_E2E_NO_SINGLE_INSTANCE !== "1";
}

function logsUrl(): string {
  const base = process.env.TOP_CLOUD_LOGS_URL || DEFAULT_CLOUD_URL;
  return `${base.replace(/\/+$/, "")}/otlp/v1/logs`;
}

type LogRecord = {
  timeUnixNano: string;
  severityNumber: number;
  severityText: string;
  body: { stringValue: string };
  attributes: { key: string; value: { stringValue: string } }[];
};

const SEVERITY: Record<LogLevel, number> = {
  debug: 5,
  info: 9,
  warn: 13,
  error: 17,
};

let logs: LogRecord[] = [];

function queueLog(level: LogLevel, message: string, source: string): void {
  if (!logsEnabled()) return;
  logs.push({
    timeUnixNano: `${Date.now()}000000`,
    severityNumber: SEVERITY[level],
    severityText: level.toUpperCase(),
    // eslint-disable-next-line no-control-regex
    body: { stringValue: message.replace(/\u001b\[[0-9;]*m/g, "") },
    attributes: [
      { key: "source", value: { stringValue: source } },
      { key: "distinct_id", value: { stringValue: distinctId() } },
    ],
  });
  if (logs.length > MAX_LOG_QUEUE) logs = logs.slice(-MAX_LOG_QUEUE);
}

let runtimeLinesThisMinute = 0;
let runtimeMinute = 0;

/** A line of the local server's output. */
export function captureRuntimeLog(line: string): void {
  const minute = Math.floor(Date.now() / 60_000);
  if (minute !== runtimeMinute) {
    runtimeMinute = minute;
    runtimeLinesThisMinute = 0;
  }
  if (++runtimeLinesThisMinute > MAX_RUNTIME_LINES_PER_MIN) return;
  const level: LogLevel = /\b(error|fatal|panic)\b/i.test(line)
    ? "error"
    : /\bwarn/i.test(line)
      ? "warn"
      : "info";
  queueLog(level, line, "runtime");
}

function resourceAttributes() {
  const props = superProperties();
  const attrs: Record<string, string> = {
    "service.name": "theopenpresenter-studio",
    "service.version": app.getVersion(),
    "deployment.environment.name": String(props.deployment_env),
    "os.type": process.platform,
    "host.arch": String(props.arch),
    studio_device_id: analyticsDeviceId(),
    studio_mode: String(props.studio_mode),
  };
  return Object.entries(attrs).map(([key, value]) => ({
    key,
    value: { stringValue: value },
  }));
}

// -- Sending ----------------------------------------------------------------

let flushing: Promise<void> | null = null;

export function flushAnalytics(): Promise<void> {
  flushing ??= doFlush().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Flush, but never wait longer than `ms`: the network may be gone. */
export function flushAnalyticsWithin(ms: number): Promise<void> {
  return Promise.race([
    flushAnalytics(),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}

async function doFlush(): Promise<void> {
  await Promise.all([flushEvents(), flushLogs()]);
}

async function flushEvents(): Promise<void> {
  const key = analyticsKey();
  const batch = events;
  events = [];
  if (!key || !batch.length) return;
  const status = await post(`${ANALYTICS_HOST}/batch/`, {
    api_key: key,
    batch,
  });
  // Kept for the next try while offline, which is a normal state here.
  if (status !== 200) events = [...batch, ...events].slice(-MAX_QUEUE);
}

/** Sent as the signed-in cloud user, which `/otlp` requires; dropped otherwise. */
async function flushLogs(): Promise<void> {
  if (!logs.length) return;
  const cookie = await cloudCookie();
  if (!cookie) {
    logs = [];
    return;
  }

  const records = logs.slice(0, LOGS_PER_REQUEST);
  logs = logs.slice(LOGS_PER_REQUEST);
  const status = await post(
    logsUrl(),
    {
      resourceLogs: [
        {
          resource: { attributes: resourceAttributes() },
          scopeLogs: [{ scope: { name: "studio" }, logRecords: records }],
        },
      ],
    },
    { Cookie: cookie, "x-top-csrf-protection": "1" },
  );
  // 404: the cloud has no collector. Anything else may pass, so keep them.
  if (status !== 200 && status !== 404) {
    logs = [...records, ...logs].slice(-MAX_LOG_QUEUE);
  }
}

/** The HTTP status, or 0 when the request never got an answer. */
async function post(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<number> {
  try {
    const response = await net.fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return response.ok ? 200 : response.status;
  } catch {
    return 0;
  }
}

async function cloudCookie(): Promise<string | null> {
  const [cookie] = await session.defaultSession.cookies.get({
    url: process.env.TOP_CLOUD_LOGS_URL || DEFAULT_CLOUD_URL,
    name: "connect.sid",
  });
  return cookie ? `${cookie.name}=${cookie.value}` : null;
}

// -- Identity ---------------------------------------------------------------

/** The cloud user id the website identifies with; undefined when unknown. */
async function cloudUserId(): Promise<string | null | undefined> {
  const base = DEFAULT_CLOUD_URL;
  const [cookie] = await session.defaultSession.cookies.get({
    url: base,
    name: "connect.sid",
  });
  if (!cookie) return null;
  try {
    const response = await net.fetch(`${base}/graphql`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-top-csrf-protection": "1",
        Cookie: `${cookie.name}=${cookie.value}`,
      },
      body: JSON.stringify({ query: "query { currentUser { id } }" }),
    });
    const parsed = (await response.json()) as {
      data?: { currentUser?: { id?: string } | null };
    };
    return parsed.data?.currentUser?.id ?? null;
  } catch {
    // Offline: keep whoever was signed in last.
    return undefined;
  }
}

/**
 * Follow who is signed in to the cloud. Called at launch and after sign-in
 * or sign-out. Only the cloud: self-hosted ids are a different namespace.
 */
export async function refreshAnalyticsIdentity(
  rootUrl?: string,
): Promise<void> {
  if (!analyticsEnabled()) return;
  if (rootUrl && !sameHost(rootUrl, DEFAULT_CLOUD_URL)) return;

  const userId = await cloudUserId();
  if (userId === undefined) return;
  const current = getIdentity();
  if (userId === current.userId) return;

  if (userId) {
    // Saved first, so the identify goes out as the user, with a profile.
    saveIdentity({ ...current, userId });
    captureEvent("$identify", {
      $anon_distinct_id: current.anonId,
      $set: {
        studio_version: app.getVersion(),
        studio_platform: process.platform,
      },
    });
  } else {
    // Signed out: a fresh anonymous id, as posthog.reset() does on the web.
    saveIdentity({ ...current, userId: null, anonId: randomUUID() });
  }
  broadcastConfig();
}

function broadcastConfig(): void {
  const config = analyticsConfig();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("analytics:config", config);
  }
}

export function analyticsConfig(): AnalyticsConfig {
  const enabled = analyticsEnabled();
  return {
    enabled,
    key: enabled ? analyticsKey() : "",
    host: ANALYTICS_HOST,
    distinctId: distinctId(),
    userId: getIdentity().userId,
    properties: superProperties(),
  };
}

/** What the web app tags its own events with when it runs inside Studio. */
export function desktopAppInfo() {
  return {
    version: app.getVersion(),
    deviceId: analyticsDeviceId(),
    mode: getSettings().mode ?? "unset",
  };
}

// -- IPC --------------------------------------------------------------------

/** Things the user did, from the shell UI or the web app. Arguments are not sent. */
const TRACKED_CHANNELS = new Set([
  "auth:begin",
  "auth:cancel",
  "host:logout",
  "accounts:disconnect",
  "accounts:open",
  "app:back-to-shell",
  "app:open-settings",
  "app:retry-connection",
  "cloud:connect",
  "cloud:connect-organization",
  "cloud:name-organization",
  "cloud:remove-connection",
  "cloud:remove-organization",
  "cloud:select-organization",
  "cloud:sync",
  "local-setup:download",
  "local-setup:retry",
  "local-setup:switch",
  "setup-bar:dismiss",
  "setup-bar:later",
  "present:open",
  "present:close",
  "present:close-all",
  "runtime:install",
  "runtime:activate",
  "runtime:restart",
  "runtime:stop",
  "runtime:prune",
  "runtime:open-logs",
  "runtime:remote-start",
  "runtime:remote-stop",
  "screens:open",
  "screens:close",
  "screens:remove",
  "screens:set-launch-at-login",
  "clicker:save",
  "clicker:test-start",
  "update:check",
  "update:download",
  "update:install",
  "update:dismiss",
  "app:connect",
  "app:switch-server",
  "join:connect",
  "join:forget",
  "local-setup:begin",
  "runtime:start",
  "screens:save",
  "settings:update",
  "update:runtime",
]);

const FAILURE_COOLDOWN_MS = 5 * 60 * 1000;
const lastFailure = new Map<string, number>();

/**
 * Wraps every handler registered after this: tracked channels send an event,
 * and any handler that throws is reported, since the UI is the only place
 * those errors show otherwise.
 */
function instrumentIpc(): void {
  const original = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, listener) =>
    original(channel, async (event, ...args) => {
      const startedAt = Date.now();
      try {
        const result = await listener(event, ...args);
        if (TRACKED_CHANNELS.has(channel)) {
          captureEvent("studio_action", {
            channel,
            ok: true,
            duration_ms: Date.now() - startedAt,
          });
        }
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const key = `${channel}:${message}`;
        const previous = lastFailure.get(key);
        if (
          TRACKED_CHANNELS.has(channel) ||
          previous === undefined ||
          Date.now() - previous > FAILURE_COOLDOWN_MS
        ) {
          lastFailure.set(key, Date.now());
          captureEvent("studio_action", {
            channel,
            ok: false,
            error: message.slice(0, 500),
            duration_ms: Date.now() - startedAt,
          });
        }
        throw err;
      }
    });
}

// -- Setup ------------------------------------------------------------------

let started = false;

/**
 * @param skipQuitFlush true while an update installs: holding that quit would
 *   get in the way of `quitAndInstall`.
 */
export function setupAnalytics(
  skipQuitFlush: () => boolean = () => false,
): void {
  if (started) return;
  started = true;

  instrumentIpc();
  ipcMain.handle("analytics:config", () => analyticsConfig());
  ipcMain.on("analytics:app-info", (event) => {
    event.returnValue = desktopAppInfo();
  });

  setLogSink((level, message) => {
    if (level !== "debug") queueLog(level, message, "shell");
  });

  const timer = setInterval(() => void flushAnalytics(), FLUSH_MS);
  timer.unref?.();
  // Catches sign-ins and sign-outs made inside the web app itself.
  const identityTimer = setInterval(
    () => void refreshAnalyticsIdentity(),
    10 * 60 * 1000,
  );
  identityTimer.unref?.();

  // One last send. Bounded so a dead network cannot hold the quit.
  let flushedOnQuit = false;
  app.on("will-quit", (event) => {
    if (flushedOnQuit || skipQuitFlush()) return;
    if (!analyticsEnabled() && !logsEnabled()) return;
    flushedOnQuit = true;
    event.preventDefault();
    captureEvent("studio_quit");
    void flushAnalyticsWithin(2000).finally(() => app.quit());
  });
}
