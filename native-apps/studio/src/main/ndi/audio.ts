import { BrowserWindow, session } from "electron";

import { logShell } from "../shell/log";
import { baseWebPreferences, loadShellUI } from "../shell/windows";

/**
 * Offscreen windows give frames but no sound, so a hidden page records the
 * output's page like a shared tab and hands its samples back.
 */
export class NdiAudio {
  private win: BrowserWindow | null = null;

  constructor(
    private readonly id: string,
    private readonly source: BrowserWindow,
  ) {}

  /** Again after each load, since a new page ends the recording */
  start(): void {
    this.stop();
    const ses = session.fromPartition(`ndi-audio-${this.id}`);
    ses.setDisplayMediaRequestHandler((_request, callback) => {
      if (this.source.isDestroyed()) return callback({});
      const frame = this.source.webContents.mainFrame;
      callback({ video: frame, audio: frame });
    });

    const win = new BrowserWindow({
      show: false,
      webPreferences: { ...baseWebPreferences(), session: ses },
    });
    this.win = win;
    win.webContents.once("did-finish-load", () => {
      win.webContents
        // As a user gesture, which recording a tab needs
        .executeJavaScript("window.startNdiAudio()", true)
        .catch((err) => logShell("error", "[ndi] no audio:", err));
    });
    loadShellUI(win, "ndiaudio");
  }

  owns(contents: Electron.WebContents): boolean {
    return (
      !!this.win && !this.win.isDestroyed() && this.win.webContents === contents
    );
  }

  stop(): void {
    const win = this.win;
    this.win = null;
    if (win && !win.isDestroyed()) win.destroy();
  }
}
