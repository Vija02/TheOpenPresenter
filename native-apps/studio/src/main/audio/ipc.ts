import {
  type IpcMainInvokeEvent,
  type WebContents,
  ipcMain,
  systemPreferences,
} from "electron";

import { isAllowedAppUrl, isShellPage } from "../shell/origins";
import { listAudioDevices, startMonitor, stopMonitor } from "./monitor";

/** For the project's recording window, and the auto record settings */
function handle<A extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: A) => R,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    const url = event.senderFrame?.url ?? "";
    if (!isAllowedAppUrl(url) && !isShellPage(url)) {
      throw new Error(`${channel} is only available to the app's own pages.`);
    }
    return fn(event, ...(args as A));
  });
}

const askForMicrophone = async () => {
  if (process.platform !== "darwin") return;
  if (!(await systemPreferences.askForMediaAccess("microphone"))) {
    throw new Error(
      "Allow TheOpenPresenter to use the microphone in System Settings > Privacy & Security, then try again.",
    );
  }
};

const watched = new WeakSet<WebContents>();
/** The latest request, as the page may stop while macOS is still asking */
const wanted = new WeakMap<WebContents, symbol>();

export function registerAudioIPC(): void {
  handle("audio:devices", () => listAudioDevices());

  /** "audio:monitor" follows, about 10 times a second */
  handle("audio:monitor-start", async (event, deviceId: unknown) => {
    if (typeof deviceId !== "string" || !deviceId.trim()) {
      throw new Error("Choose a device first.");
    }
    const page = event.sender;
    const request = Symbol();
    wanted.set(page, request);
    await askForMicrophone();
    if (page.isDestroyed() || wanted.get(page) !== request) return;
    if (!watched.has(page)) {
      watched.add(page);
      const stop = () => {
        wanted.delete(page);
        stopMonitor(page);
      };
      page.once("destroyed", stop);
      // A reload can't say it's done with the device
      page.on("did-start-navigation", (details) => {
        if (details.isMainFrame && !details.isSameDocument) stop();
      });
    }
    startMonitor(page, deviceId);
  });
  handle("audio:monitor-stop", (event) => {
    wanted.delete(event.sender);
    stopMonitor(event.sender);
  });
}
