import { BrowserWindow, app, globalShortcut, screen, shell } from "electron";
import { join } from "path";

import { displayName } from "../screens/config";
import { openExternalSafely } from "./external";
import { logShell } from "./log";
import { isAllowedAppUrl } from "./origins";

const PRELOAD_PATH = join(__dirname, "../preload/index.js");
const RENDERER_URL = process.env["ELECTRON_RENDERER_URL"];

export const ICON_PATH = app.isPackaged
  ? join(process.resourcesPath, "icon.png")
  : join(__dirname, "../../packaging/icon.png");

let mainWin: BrowserWindow | null = null;
/** Presentation windows, keyed by renderer id so each output is addressable. */
const presentWins = new Map<string, BrowserWindow>();

export function getMainWindow(): BrowserWindow | null {
  return mainWin;
}

const mainWindowListeners = new Set<(win: BrowserWindow) => void>();

/** Hear about each new main window, for things that sit inside it. */
export function onMainWindowCreated(
  listener: (win: BrowserWindow) => void,
): () => void {
  mainWindowListeners.add(listener);
  return () => mainWindowListeners.delete(listener);
}

export { baseWebPreferences, guardNavigation };

/**
 * Stop a window navigating itself somewhere we did not sanction
 */
function guardNavigation(win: BrowserWindow, openExternally = true): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (openExternally) void openExternalSafely(url).catch(() => {});
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (isAllowedAppUrl(url)) return;
    event.preventDefault();
    logShell("warn", `[shell] blocked navigation to ${url}`);
    if (openExternally) void openExternalSafely(url).catch(() => {});
  });

  // A webview would get its own renderer with our preload attached.
  win.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
}

function baseWebPreferences() {
  return {
    preload: PRELOAD_PATH,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webviewTag: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    backgroundThrottling: false,
    autoplayPolicy: "no-user-gesture-required" as const,
  };
}

/**
 * The window the app itself runs in. Created hidden and shown only once it has
 * something real to display, so nobody watches an empty frame during startup.
 */
export function createMainWindow(): BrowserWindow {
  mainWin = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: "#111111",
    title: "TheOpenPresenter",
    icon: ICON_PATH,
    webPreferences: baseWebPreferences(),
  });
  guardNavigation(mainWin);
  keepOffSiteRoot(mainWin);

  mainWin.on("closed", () => {
    mainWin = null;
  });

  const created = mainWin;
  for (const listener of mainWindowListeners) listener(created);
  return mainWin;
}

/**
 * Load one of the shell's own React entry points
 */
export function loadShellUI(
  win: Pick<BrowserWindow, "loadURL" | "loadFile">,
  entry:
    | "onboarding"
    | "panel"
    | "screens"
    | "screenstatus"
    | "loading"
    | "unreachable"
    | "update"
    | "setupbar"
    | "disconnected"
    | "ndiaudio",
  panel?: string,
): void {
  const hash = panel ? `#${panel}` : "";
  if (RENDERER_URL) {
    win.loadURL(`${RENDERER_URL}/${entry}.html${hash}`);
  } else {
    win.loadFile(join(__dirname, `../renderer/${entry}.html`), {
      hash: panel,
    });
  }
}

export function appEntryUrl(url: string, organizationSlug?: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.pathname === "/" && !parsed.search && !parsed.hash) {
      parsed.pathname = organizationSlug
        ? `/o/${encodeURIComponent(organizationSlug)}`
        : "/o";
      return parsed.toString();
    }
  } catch {
    // Not parseable. Return it as given and let the window report it.
  }
  return url;
}

/** Redirect to org page when we hit server root page */
export function rootRedirect(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol) || parsed.pathname !== "/") {
      return null;
    }
    if (!isAllowedAppUrl(url)) return null;
    // The shell's own pages in development; never a server.
    if (RENDERER_URL && new URL(RENDERER_URL).origin === parsed.origin) {
      return null;
    }
    return `${parsed.origin}/o`;
  } catch {
    return null;
  }
}

/** Send the main window to /o whenever it lands on a server's root. */
function keepOffSiteRoot(win: BrowserWindow): void {
  win.webContents.on("will-navigate", (event, url) => {
    const target = rootRedirect(url);
    if (!target) return;
    event.preventDefault();
    void win.loadURL(target);
  });
  // A server redirect to /, or the page itself moving there without a load
  // (a "Home" link in the app).
  const redirect = (url: string) => {
    const target = rootRedirect(url);
    if (target) void win.loadURL(target);
  };
  win.webContents.on("did-navigate", (_event, url) => redirect(url));
  win.webContents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
    if (isMainFrame) redirect(url);
  });
}

/** Point the main window at a server, replacing the shell's own UI. */
export function navigateToServer(url: string): void {
  const target = appEntryUrl(url);
  if (!isAllowedAppUrl(target)) {
    logShell("error", `[shell] refused to navigate to ${target}`);
    return;
  }
  if (!mainWin || mainWin.isDestroyed()) createMainWindow();
  mainWin!.loadURL(target).catch((err) => {
    logShell("error", "[windows] failed to load", target, err);
  });
}

/** Windows currently showing a page from `serverUrl`'s origin. */
function windowsShowing(serverUrl: string): BrowserWindow[] {
  let origin: string;
  try {
    origin = new URL(serverUrl).origin;
  } catch {
    return [];
  }
  return BrowserWindow.getAllWindows().filter((win) => {
    if (win.isDestroyed()) return false;
    try {
      return new URL(win.webContents.getURL()).origin === origin;
    } catch {
      return false;
    }
  });
}

export function isShowingServer(serverUrl: string): boolean {
  return windowsShowing(serverUrl).length > 0;
}

/** Re-run the queries on screen in `serverUrl`'s windows (see the web app's refetchExchange). */
export function refetchServerWindows(serverUrl: string): void {
  for (const win of windowsShowing(serverUrl)) {
    win.webContents
      .executeJavaScript(`window.dispatchEvent(new Event("top:refetch"))`)
      .catch((err) => logShell("error", "[windows] refetch failed", err));
  }
}

export function reloadServerWindows(previousUrl: string, url: string): void {
  let next: URL;
  try {
    next = new URL(url);
  } catch {
    return;
  }

  for (const win of windowsShowing(previousUrl)) {
    const current = new URL(win.webContents.getURL());
    if (current.origin === next.origin) {
      win.webContents.reload();
      continue;
    }
    // Came back on another port: same page, new address.
    current.protocol = next.protocol;
    current.host = next.host;
    const target = current.toString();
    if (!isAllowedAppUrl(target)) continue;
    win.loadURL(target).catch((err) => {
      logShell("error", "[windows] failed to reload", target, err);
    });
  }
}

/**
 * Go back to setup. Hides the app window rather than navigating it, so
 * whatever was on screen survives.
 */
export function backToShellUI(): void {
  closePanelWindow();
  closeScreensWindow();
  openOnboardingWindow();
  if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
}

/**
 * A shell window of sections, one per entry. Opening it again focuses it and
 * switches to the section asked for.
 */
function sectionedWindow(
  entry: "panel" | "screens",
  title: string,
): {
  open: (section?: string) => BrowserWindow;
  close: () => void;
} {
  let win: BrowserWindow | null = null;

  const open = (section?: string) => {
    if (win && !win.isDestroyed()) {
      win.focus();
      if (section) {
        void win.webContents
          .executeJavaScript(
            `window.location.hash = ${JSON.stringify(section)}`,
          )
          .catch(() => {
            // Not loaded yet: it reads the hash it was opened with anyway.
          });
      }
      return win;
    }

    win = new BrowserWindow({
      width: 760,
      height: 580,
      minWidth: 620,
      minHeight: 460,
      show: false,
      backgroundColor: "#111111",
      title,
      icon: ICON_PATH,
      // A utility window, not a second main window.
      autoHideMenuBar: true,
      parent: mainWin ?? undefined,
      webPreferences: baseWebPreferences(),
    });
    guardNavigation(win);

    const created = win;
    loadShellUI(created, entry, section);
    created.once("ready-to-show", () => created.show());
    created.on("closed", () => {
      if (win === created) win = null;
    });
    return created;
  };

  const close = () => {
    if (win && !win.isDestroyed()) win.close();
    win = null;
  };

  return { open, close };
}

const settingsWindow = sectionedWindow("panel", "Settings");
export const openPanelWindow = settingsWindow.open;
export const closePanelWindow = settingsWindow.close;

const screensWindow = sectionedWindow("screens", "Kiosk settings");
export const openScreensWindow = screensWindow.open;
export const closeScreensWindow = screensWindow.close;

// -- Loading ----------------------------------------------------------------
let loadingWin: BrowserWindow | null = null;

export function openLoadingWindow(): BrowserWindow {
  if (loadingWin && !loadingWin.isDestroyed()) {
    loadingWin.focus();
    return loadingWin;
  }

  loadingWin = new BrowserWindow({
    width: 420,
    height: 300,
    frame: false,
    resizable: false,
    movable: true,
    show: false,
    backgroundColor: "#111111",
    title: "TheOpenPresenter",
    icon: ICON_PATH,
    skipTaskbar: false,
    webPreferences: baseWebPreferences(),
  });
  guardNavigation(loadingWin);

  loadShellUI(loadingWin, "loading");
  loadingWin.once("ready-to-show", () => loadingWin?.show());
  loadingWin.on("closed", () => {
    loadingWin = null;
  });

  return loadingWin;
}

export function closeLoadingWindow(): void {
  if (loadingWin && !loadingWin.isDestroyed()) loadingWin.destroy();
  loadingWin = null;
}

export function getLoadingWindow(): BrowserWindow | null {
  return loadingWin;
}

// -- Unreachable ------------------------------------------------------------
let unreachableWin: BrowserWindow | null = null;

export function openUnreachableWindow(
  label: string,
  url: string,
): BrowserWindow {
  if (unreachableWin && !unreachableWin.isDestroyed()) {
    unreachableWin.focus();
    return unreachableWin;
  }

  unreachableWin = new BrowserWindow({
    width: 480,
    height: 380,
    resizable: false,
    show: false,
    backgroundColor: "#111111",
    title: "TheOpenPresenter",
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: baseWebPreferences(),
  });
  guardNavigation(unreachableWin);

  const params = new URLSearchParams({ label, url });
  loadShellUI(unreachableWin, "unreachable", params.toString());
  unreachableWin.once("ready-to-show", () => unreachableWin?.show());
  unreachableWin.on("closed", () => {
    unreachableWin = null;
  });

  return unreachableWin;
}

export function isUnreachableShowing(): boolean {
  return !!unreachableWin && !unreachableWin.isDestroyed();
}

export function closeUnreachableWindow(): void {
  if (unreachableWin && !unreachableWin.isDestroyed()) unreachableWin.destroy();
  unreachableWin = null;
}

// -- Update -----------------------------------------------------------------
let updateWin: BrowserWindow | null = null;

/** Offer an app update. Rides on the main window when there is one. */
export function openUpdateWindow(): BrowserWindow {
  if (updateWin && !updateWin.isDestroyed()) {
    updateWin.focus();
    return updateWin;
  }

  const parent = mainWin && !mainWin.isDestroyed() ? mainWin : undefined;
  updateWin = new BrowserWindow({
    width: 420,
    height: 360,
    resizable: false,
    minimizable: false,
    maximizable: false,
    show: false,
    backgroundColor: "#111111",
    title: "Update available",
    icon: ICON_PATH,
    autoHideMenuBar: true,
    parent,
    webPreferences: baseWebPreferences(),
  });
  guardNavigation(updateWin);

  loadShellUI(updateWin, "update");
  updateWin.once("ready-to-show", () => updateWin?.show());
  updateWin.on("closed", () => {
    updateWin = null;
  });

  return updateWin;
}

export function closeUpdateWindow(): void {
  if (updateWin && !updateWin.isDestroyed()) updateWin.close();
  updateWin = null;
}

// -- Onboarding -------------------------------------------------------------
let onboardingWin: BrowserWindow | null = null;

export function openOnboardingWindow(): BrowserWindow {
  if (onboardingWin && !onboardingWin.isDestroyed()) {
    onboardingWin.focus();
    return onboardingWin;
  }

  onboardingWin = new BrowserWindow({
    width: 720,
    height: 640,
    minWidth: 560,
    minHeight: 520,
    show: false,
    backgroundColor: "#111111",
    title: "Welcome to TheOpenPresenter",
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: baseWebPreferences(),
  });
  guardNavigation(onboardingWin);

  loadShellUI(onboardingWin, "onboarding");
  onboardingWin.once("ready-to-show", () => onboardingWin?.show());

  onboardingWin.on("closed", () => {
    onboardingWin = null;
  });

  return onboardingWin;
}

export function closeOnboardingWindow(): void {
  if (onboardingWin && !onboardingWin.isDestroyed()) onboardingWin.destroy();
  onboardingWin = null;
}

export function getOnboardingWindow(): BrowserWindow | null {
  return onboardingWin;
}

/**
 * Hand the window over to the running server. The end of every startup path:
 * whatever was showing progress goes away as the app window appears.
 */
export function showAppWindow(url: string, organizationSlug?: string): void {
  const entry = appEntryUrl(url, organizationSlug);
  if (!isAllowedAppUrl(entry)) {
    logShell("error", `[shell] refused to show ${entry}`);
    return;
  }

  const win = mainWin && !mainWin.isDestroyed() ? mainWin : createMainWindow();

  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    win.show();
    win.focus();
    // An update offered during startup would otherwise end up behind the app.
    if (updateWin && !updateWin.isDestroyed()) {
      updateWin.setParentWindow(win);
      updateWin.moveTop();
    }
    // Only after the app is visible, so the screen is never empty.
    closeLoadingWindow();
    closeOnboardingWindow();
  };

  // `ready-to-show` fires once per window, so on its own it stranded
  // onboarding on "Connecting…" when the main window had already shown during
  // startup. `did-finish-load` fires every load; the guard makes them
  // idempotent.
  win.webContents.once("did-finish-load", reveal);
  win.once("ready-to-show", reveal);

  win.loadURL(entry);
}

// -- Presentation windows ---------------------------------------------------
export type MonitorInfo = {
  id: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  isPrimary: boolean;
  isCurrent: boolean;
};

export function listMonitors(from?: BrowserWindow | null): MonitorInfo[] {
  const primary = screen.getPrimaryDisplay();
  const current =
    from && !from.isDestroyed()
      ? screen.getDisplayMatching(from.getBounds())
      : null;
  return screen.getAllDisplays().map((display) => ({
    id: String(display.id),
    name: displayName(display),
    width: display.bounds.width,
    height: display.bounds.height,
    x: display.bounds.x,
    y: display.bounds.y,
    isPrimary: display.id === primary.id,
    isCurrent: display.id === current?.id,
  }));
}

/** Tell the app the display layout changed, so an open picker redraws. */
export function notifyMonitorsChanged(): void {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send("present-monitors-changed");
  }
}

function resolveDisplay(index: number, id?: string) {
  const displays = screen.getAllDisplays();
  const byId = id ? displays.find((d) => String(d.id) === id) : undefined;
  return byId ?? displays[index] ?? displays[0];
}

/**
 * Tiling window managers put every new window on the focused output and
 * ignore the position it asks for. They do float splash windows, and a
 * floating window can then be moved. Only applied where that has been
 * checked: on GNOME or KDE a splash window may not be given focus.
 */
function needsFloatingHint(): boolean {
  if (process.platform !== "linux") return false;
  const desktop = [process.env.XDG_CURRENT_DESKTOP, process.env.DESKTOP_SESSION]
    .join(":")
    .toLowerCase();
  return !!process.env.I3SOCK || desktop.split(":").includes("i3");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Move a shown window onto `display`, retrying until it */
async function moveToDisplay(
  win: BrowserWindow,
  display: Electron.Display,
): Promise<void> {
  const deadline = Date.now() + 1500;
  do {
    win.setBounds(display.bounds);
    await sleep(60);
    if (win.isDestroyed()) return;
    if (screen.getDisplayMatching(win.getBounds()).id === display.id) return;
  } while (Date.now() < deadline);
  logShell("warn", `[present] window did not move to display ${display.id}`);
}

// macOS native fullscreen moves the window to its own Space, hiding the
// operator's main window behind a Space switch every time they present.
function isPresentFullScreen(win: BrowserWindow): boolean {
  return process.platform === "darwin"
    ? win.isSimpleFullScreen()
    : win.isFullScreen();
}

function enterPresentFullScreen(win: BrowserWindow): void {
  if (process.platform === "darwin") win.setSimpleFullScreen(true);
  else win.setFullScreen(true);
}

/**
 * A fullscreen window is pinned to its output: moving it does nothing until
 * it has left fullscreen, which the window manager does asynchronously.
 */
function leavePresentFullScreen(win: BrowserWindow): Promise<void> {
  if (!isPresentFullScreen(win)) return Promise.resolve();
  if (process.platform === "darwin") {
    win.setSimpleFullScreen(false);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    // Some window managers never confirm, so do not wait forever.
    const timer = setTimeout(resolve, 1000);
    win.once("leave-full-screen", () => {
      clearTimeout(timer);
      resolve();
    });
    win.setFullScreen(false);
  });
}

/** A frameless output window, created hidden on `display`. */
export function createOutputWindow(
  display: Electron.Display,
  title: string,
  onEscape: () => void,
): BrowserWindow {
  const win = new BrowserWindow({
    frame: false,
    show: false,
    backgroundColor: "#000000",
    title,
    icon: ICON_PATH,
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    ...(needsFloatingHint() && { type: "splash" }),
    webPreferences: baseWebPreferences(),
  });
  // Nobody is at an output to see a browser tab it opened.
  guardNavigation(win, false);

  let ownsEscape = false;
  win.on("closed", () => {
    if (ownsEscape) globalShortcut.unregister("Escape");
  });
  // Only while focused: a global Escape would fire while the operator is
  // typing in the main window.
  win.on("focus", () => {
    ownsEscape = true;
    globalShortcut.register("Escape", onEscape);
  });
  win.on("blur", () => {
    ownsEscape = false;
    globalShortcut.unregister("Escape");
  });

  return win;
}

/** Show an output window fullscreen on `display`, moving it there first. */
export async function showFullScreenOn(
  win: BrowserWindow,
  display: Electron.Display,
  focus = true,
): Promise<void> {
  const onTarget =
    win.isVisible() &&
    screen.getDisplayMatching(win.getBounds()).id === display.id;
  if (!onTarget) {
    await leavePresentFullScreen(win);
    if (win.isDestroyed()) return;
    if (focus) win.show();
    else win.showInactive();
    await moveToDisplay(win, display);
    if (win.isDestroyed()) return;
  }

  enterPresentFullScreen(win);
  if (focus) win.focus();
}

export async function openPresentWindow(
  url: string,
  monitorIndex: number,
  rendererId = "1",
  monitorId?: string,
): Promise<void> {
  const display = resolveDisplay(monitorIndex, monitorId);
  if (!display) throw new Error("No displays available");

  let win = presentWins.get(rendererId);

  if (!win || win.isDestroyed()) {
    win = createOutputWindow(display, "TheOpenPresenter Renderer", () =>
      closePresentWindow(rendererId),
    );
    presentWins.set(rendererId, win);

    win.on("closed", () => {
      presentWins.delete(rendererId);
      mainWin?.webContents.send(
        "present-windows-changed",
        listPresentWindows(),
      );
    });
  }

  const target = win;
  if (target.webContents.getURL() !== url) {
    target.loadURL(url).catch(() => {});
  }

  await showFullScreenOn(target, display);
  if (target.isDestroyed()) return;
  mainWin?.webContents.send("present-windows-changed", listPresentWindows());
}

export function closePresentWindow(rendererId = "1"): void {
  const win = presentWins.get(rendererId);
  if (win && !win.isDestroyed()) win.close();
  presentWins.delete(rendererId);
  mainWin?.webContents.send("present-windows-changed", listPresentWindows());
}

export function closeAllPresentWindows(): void {
  for (const id of [...presentWins.keys()]) closePresentWindow(id);
}

export function listPresentWindows(): string[] {
  return [...presentWins.keys()];
}

/** Re-apply geometry when displays change under a live presentation. */
export function repositionPresentWindows(): void {
  for (const [, win] of presentWins) {
    if (win.isDestroyed()) continue;
    const display = screen.getDisplayNearestPoint(win.getBounds());
    win.setBounds(display.bounds);
  }
}
