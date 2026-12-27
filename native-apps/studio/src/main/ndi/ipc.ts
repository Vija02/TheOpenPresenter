import { ipcMain } from "electron";

import { isAllowedAppUrl, isShellPage } from "../shell/origins";
import {
  NDI_FRAME_RATES,
  type NdiOptions,
  cleanOptions,
  getNdiOptions,
} from "./config";
import {
  configureNdi,
  listNdiOutputs,
  sendNdiAudio,
  startNdi,
  stopNdi,
} from "./outputs";

export function registerNdiIPC(): void {
  ipcMain.handle("ndi:list", () => listNdiOutputs());
  ipcMain.handle("ndi:options", (_event, rendererId: string) => ({
    ...getNdiOptions(rendererId),
    frameRates: NDI_FRAME_RATES,
  }));

  ipcMain.handle(
    "ndi:start",
    async (
      _event,
      args: { url: string; rendererId: string; outputName: string },
    ) => {
      // The page picks the URL, and it's loaded with our preload
      if (!isAllowedAppUrl(args.url)) {
        throw new Error("Refused to send a URL from outside this server.");
      }
      await startNdi(args.rendererId, args.url, args.outputName);
      return listNdiOutputs();
    },
  );
  ipcMain.handle(
    "ndi:configure",
    (_event, args: { rendererId: string; options: NdiOptions }) =>
      configureNdi(args.rendererId, cleanOptions(args.options)),
  );
  ipcMain.handle("ndi:stop", (_event, rendererId: string) => {
    stopNdi(rendererId);
    return listNdiOutputs();
  });

  ipcMain.handle(
    "ndi:audio",
    (
      event,
      args: { samples: Float32Array; channels: number; sampleRate: number },
    ) => {
      if (!isShellPage(event.senderFrame?.url)) return;
      sendNdiAudio(event.sender, args.samples, args.channels, args.sampleRate);
    },
  );
}
