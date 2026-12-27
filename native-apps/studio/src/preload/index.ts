import { contextBridge, ipcRenderer, webUtils } from "electron";

/**
 * The API exposed to both the shell's own UI and the web app once the window
 * navigates to the server. `theOpenPresenterDesktop` is deliberately
 * shell-agnostic: the web code branches on capability, not on which shell it
 * is running inside.
 */
type AppInfo = { version: string; deviceId: string; mode: string };

/** For the web app's analytics. Null if main is not answering. */
function appInfo(): AppInfo | null {
  try {
    return (ipcRenderer.sendSync("analytics:app-info") as AppInfo) ?? null;
  } catch {
    return null;
  }
}

const api = {
  isDesktop: true,
  shell: "electron" as const,
  platform: process.platform,
  appInfo: appInfo(),

  invoke: (channel: string, args?: unknown): Promise<unknown> =>
    ipcRenderer.invoke(channel, args),

  on: (channel: string, handler: (payload: unknown) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) =>
      handler(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },

  // -- Presentation ---------------------------------------------------------
  listMonitors: () => ipcRenderer.invoke("present:monitors"),
  present: (url: string, monitorIndex: number, rendererId?: string) =>
    ipcRenderer.invoke("present:open", { url, monitorIndex, rendererId }),
  stopPresenting: (rendererId?: string) =>
    ipcRenderer.invoke("present:close", rendererId),
  listPresentWindows: () => ipcRenderer.invoke("present:list"),

  // -- NDI ------------------------------------------------------------------
  ndi: {
    list: () => ipcRenderer.invoke("ndi:list"),
    options: (rendererId: string) =>
      ipcRenderer.invoke("ndi:options", rendererId),
    start: (url: string, rendererId: string, outputName: string) =>
      ipcRenderer.invoke("ndi:start", { url, rendererId, outputName }),
    configure: (rendererId: string, options: unknown) =>
      ipcRenderer.invoke("ndi:configure", { rendererId, options }),
    stop: (rendererId: string) => ipcRenderer.invoke("ndi:stop", rendererId),
  },

  // -- Files ----------------------------------------------------------------
  /** Where a dropped or picked file is on disk; "" if it isn't a real file */
  getPathForFile: (file: File) => {
    const filePath = webUtils.getPathForFile(file);
    if (filePath) ipcRenderer.send("linked-files:allow", filePath);
    return filePath;
  },
  /** This install's iroh endpoint id */
  nodeId: () => ipcRenderer.invoke("app:node-id") as Promise<string | null>,
  /** "linked-files:changed" fires with the path after each save */
  watchLinkedFiles: (filePaths: string[]) =>
    ipcRenderer.invoke("linked-files:watch", filePaths) as Promise<string[]>,
  readLinkedFile: (filePath: string) =>
    ipcRenderer.invoke("linked-files:read", filePath) as Promise<Uint8Array>,

  // -- Audio ----------------------------------------------------------------
  audio: {
    devices: () => ipcRenderer.invoke("audio:devices"),
    setups: () => ipcRenderer.invoke("audio:setups"),
    /** "audio:monitor" fires with its levels until it's stopped */
    startMonitor: (deviceId: string) =>
      ipcRenderer.invoke("audio:monitor-start", deviceId),
    stopMonitor: () => ipcRenderer.invoke("audio:monitor-stop"),
    /** "autoRecord:changed" fires when it may have changed */
    projectRecording: (projectId: string) =>
      ipcRenderer.invoke("audio:project-recording", projectId),
    setProjectRecording: (input: unknown) =>
      ipcRenderer.invoke("audio:set-project-recording", input),
  },

  // -- Shell ----------------------------------------------------------------
  openExternal: (url: string) => ipcRenderer.invoke("app:open-external", url),
  backToShell: () => ipcRenderer.invoke("app:back-to-shell"),
};

contextBridge.exposeInMainWorld("theOpenPresenterDesktop", api);

export type DesktopApi = typeof api;
