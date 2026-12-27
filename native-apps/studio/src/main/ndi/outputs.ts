import { BrowserWindow, screen } from "electron";
import { Worker } from "worker_threads";

import { logShell } from "../shell/log";
import {
  baseWebPreferences,
  getMainWindow,
  guardNavigation,
} from "../shell/windows";
import { NdiAudio } from "./audio";
import {
  NDI_SIZE,
  type NdiOptions,
  getNdiOptions,
  ndiPageUrl,
  ndiSourceName,
  saveNdiOptions,
  windowFor,
} from "./config";
import { type FromWorker, IDLE_FPS, type ToWorker } from "./messages";
import workerPath from "./worker?modulePath";

export type NdiOutput = NdiOptions & {
  rendererId: string;
  name: string;
  /** The page without what we add to it */
  url: string;
  receivers: number;
};

type Running = NdiOutput & {
  win: BrowserWindow;
  audio: NdiAudio;
  ready: Promise<void>;
  settle: { resolve: () => void; reject: (err: Error) => void };
  retry?: NodeJS.Timeout;
};

const RELOAD_MS = 3000;

const running = new Map<string, Running>();

export function listNdiOutputs(): NdiOutput[] {
  return [...running.values()].map(
    ({ rendererId, name, url, receivers, transparent, fps }) => ({
      rendererId,
      name,
      url,
      receivers,
      transparent,
      fps,
    }),
  );
}

function notify(): void {
  const main = getMainWindow();
  if (main && !main.isDestroyed()) {
    main.webContents.send("ndi:changed", listNdiOutputs());
  }
}

let worker: Worker | null = null;

function post(message: ToWorker, transfer: ArrayBuffer[] = []): void {
  if (!worker) {
    const created = new Worker(workerPath);
    worker = created;
    created.on("message", onWorkerMessage);
    created.on("error", (err) => {
      logShell("error", "[ndi] worker failed:", err);
      if (worker !== created) return;
      worker = null;
      for (const output of [...running.values()]) {
        output.settle.reject(err);
        drop(output);
      }
    });
  }
  worker.postMessage(message, transfer);
}

function explain(reason: string, name: string): string {
  if (reason.includes("libavahi")) {
    return "NDI needs Avahi. Install it, then try again.";
  }
  if (reason.includes("Failed to create NDI sender")) {
    return `NDI couldn't start "${name}". Something else on this computer may be sending under that name.`;
  }
  return "NDI could not start on this computer.";
}

function onWorkerMessage(message: FromWorker): void {
  const output = running.get(message.id);
  if (!output) return;
  switch (message.type) {
    case "created":
      output.settle.resolve();
      break;
    case "failed":
      logShell("error", `[ndi] could not start: ${message.message}`);
      output.settle.reject(new Error(explain(message.message, output.name)));
      drop(output);
      // A thread remembers a failed import, so try again in a new one
      if (running.size === 0) {
        void worker?.terminate();
        worker = null;
      }
      break;
    case "receivers":
      output.receivers = message.count;
      setFrameRate(output);
      notify();
      break;
  }
}

function setFrameRate({ win, receivers, fps }: Running): void {
  if (win.isDestroyed()) return;
  win.webContents.setFrameRate(receivers > 0 ? fps : IDLE_FPS);
  win.webContents.invalidate();
}

function createWindow(): BrowserWindow {
  const { width, height, scale } = windowFor(NDI_SIZE, screen.getAllDisplays());
  const win = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    width,
    height,
    // Or it can't be bigger than the display
    minWidth: width,
    minHeight: height,
    title: "TheOpenPresenter NDI",
    webPreferences: {
      ...baseWebPreferences(),
      offscreen: { deviceScaleFactor: scale },
    },
  });
  guardNavigation(win, false);
  win.webContents.setAudioMuted(true);
  return win;
}

function loadPage(output: Running): void {
  clearTimeout(output.retry);
  output.win.loadURL(ndiPageUrl(output.url, output)).catch(() => {});
}

function watchWindow(output: Running): void {
  const { win, rendererId } = output;
  const contents = win.webContents;

  contents.on("paint", (_event, _dirty, image) => {
    if (running.get(rendererId) !== output) return;
    const { width, height } = image.getSize();
    if (!width || !height) return;
    const bitmap = image.toBitmap();
    const whole =
      bitmap.byteOffset === 0 && bitmap.byteLength === bitmap.buffer.byteLength;
    const data = (
      whole
        ? bitmap.buffer
        : bitmap.buffer.slice(
            bitmap.byteOffset,
            bitmap.byteOffset + bitmap.byteLength,
          )
    ) as ArrayBuffer;
    post({ type: "frame", id: rendererId, data, width, height }, [data]);
  });

  contents.on("did-finish-load", () => {
    if (running.get(rendererId) === output) output.audio.start();
  });

  const retry = (why: string) => {
    if (running.get(rendererId) !== output) return;
    logShell("warn", `[ndi] ${why}, reloading`);
    clearTimeout(output.retry);
    output.retry = setTimeout(() => {
      if (running.get(rendererId) === output) loadPage(output);
    }, RELOAD_MS);
  };
  contents.on("did-fail-load", (_event, code, description, _url, isMain) => {
    // -3 is ERR_ABORTED: replaced by another load
    if (isMain && code !== -3) retry(`failed to load (${description})`);
  });
  contents.on("did-navigate", (_event, _url, status) => {
    if (status >= 400) retry(`the server answered ${status}`);
  });
  contents.on("render-process-gone", (_event, { reason }) =>
    retry(`crashed (${reason})`),
  );
  win.on("closed", () => {
    if (running.get(rendererId) === output) stopNdi(rendererId);
  });
}

function drop(output: Running): void {
  if (running.get(output.rendererId) !== output) return;
  running.delete(output.rendererId);
  output.audio.stop();
  if (!output.win.isDestroyed()) output.win.destroy();
  notify();
}

export async function startNdi(
  rendererId: string,
  url: string,
  outputName: string,
): Promise<void> {
  const name = ndiSourceName(outputName);
  const existing = running.get(rendererId);
  // Receivers keep the connection as long as the name stays
  if (existing && existing.name === name) {
    if (existing.url !== url) {
      existing.url = url;
      loadPage(existing);
      notify();
    }
    return existing.ready;
  }
  if (existing) stopNdi(rendererId);

  const options = getNdiOptions(rendererId);
  const win = createWindow();
  let settle!: Running["settle"];
  const ready = new Promise<void>((resolve, reject) => {
    settle = { resolve, reject };
  });
  // Nobody may be waiting for it
  ready.catch(() => {});
  const output: Running = {
    rendererId,
    name,
    receivers: 0,
    ...options,
    win,
    audio: new NdiAudio(rendererId, win),
    url,
    ready,
    settle,
  };
  running.set(rendererId, output);
  post({ type: "create", id: rendererId, name, ...options });
  watchWindow(output);
  setFrameRate(output);
  loadPage(output);
  await ready;
  notify();
}

function applyOptions(output: Running, options: NdiOptions): void {
  const reload = output.transparent !== options.transparent;
  Object.assign(output, options);
  saveNdiOptions(output.rendererId, options);
  post({ type: "options", id: output.rendererId, ...options });
  setFrameRate(output);
  if (reload) loadPage(output);
  notify();
}

export function configureNdi(rendererId: string, options: NdiOptions): void {
  const output = running.get(rendererId);
  if (output) applyOptions(output, options);
  else saveNdiOptions(rendererId, options);
}

export function stopNdi(rendererId: string): void {
  const output = running.get(rendererId);
  if (!output) return;
  output.settle.reject(new Error("Stopped."));
  post({ type: "destroy", id: rendererId });
  drop(output);
}

export function stopAllNdi(): void {
  for (const id of [...running.keys()]) stopNdi(id);
}

export function sendNdiAudio(
  from: Electron.WebContents,
  samples: Float32Array,
  channels: number,
  sampleRate: number,
): void {
  for (const [id, output] of running) {
    if (!output.audio.owns(from)) continue;
    // IPC hands over a view, and only the whole buffer can be moved
    const data = samples.slice().buffer as ArrayBuffer;
    post({ type: "audio", id, data, channels, sampleRate }, [data]);
  }
}

const isNdiWindow = (win: BrowserWindow): boolean =>
  [...running.values()].some(
    (o) => o.win === win || o.audio.owns(win.webContents),
  );

/** Without NDI's hidden ones */
export const userWindows = (): BrowserWindow[] =>
  BrowserWindow.getAllWindows().filter(
    (win) => !win.isDestroyed() && !isNdiWindow(win),
  );
