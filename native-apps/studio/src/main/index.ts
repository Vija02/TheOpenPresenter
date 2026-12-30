import { BrowserWindow, app, screen } from "electron";

import { startAutoRecording, stopAutoRecording } from "./autoRecord";
import { registerIPC } from "./ipc";
import { stopAllNdi, userWindows } from "./ndi/outputs";
import { runtime } from "./runtime/client";
import { helper } from "./runtime/helper";
import { registerTicket } from "./runtime/remote";
import { openScreensOnLaunch, syncAll as syncScreens } from "./screens/windows";
import { chromiumDir, runtimeRoot } from "./settings/paths";
import {
  DEFAULT_CHANNEL,
  type Settings,
  computerAt,
  getSettings,
  resolveRootUrl,
  resolveRuntimeSource,
} from "./settings/store";
import {
  captureEvent,
  captureRuntimeLog,
  refreshAnalyticsIdentity,
  setupAnalytics,
} from "./shell/analytics";
import {
  reportPreviousNativeCrashes,
  setupCrashReporting,
} from "./shell/crashes";
import { reportDiagnosis } from "./shell/diagnostics";
import { logShell } from "./shell/log";
import { setupMemoryReporting } from "./shell/memory";
import { refreshMenu, setupMenu } from "./shell/menu";
import { setupTray } from "./shell/tray";
import {
  checkAtLaunch,
  isInstallingUpdate,
  setupUpdates,
} from "./shell/updates";
import {
  backToShellUI,
  closeAllPresentWindows,
  closeLoadingWindow,
  getMainWindow,
  isShowingServer,
  navigateToServer,
  notifyMonitorsChanged,
  openLoadingWindow,
  openOnboardingWindow,
  openUnreachableWindow,
  reloadServerWindows,
  repositionPresentWindows,
  showAppWindow,
} from "./shell/windows";

/**
 * Windows taskbar grouping and the Linux desktop entry name.
 *
 * `.studio` rather than `.desktop`: the Tauri desktop-screen app already uses
 * `com.theopenpresenter.desktop`, and two apps sharing an ID collide over the
 * autostart entry and taskbar grouping. This app supersedes the Tauri Studio
 * app (`com.theopenpresenter`), which is being retired rather than upgraded,
 * so it takes a new ID rather than inheriting that one.
 */
export const APP_ID = "com.theopenpresenter.studio";

// Keep Electron's own state beside the runtime rather than in the platform
// default, so one install is one folder: deleting it takes the cloud session
// with the instance it belongs to. Must happen before anything touches a
// session or a path, hence up here rather than inside `whenReady`.
app.setPath("userData", chromiumDir());
app.setPath("sessionData", chromiumDir());

// Presentation output must not be throttled when the operator is working in
// another window, which is exactly when it matters most.
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

if (process.platform === "linux") {
  app.commandLine.appendSwitch("ignore-gpu-blocklist");
  app.commandLine.appendSwitch("enable-gpu-rasterization");
  app.commandLine.appendSwitch("enable-zero-copy");
  app.commandLine.appendSwitch(
    "enable-features",
    [
      "VaapiVideoDecoder",
      "VaapiVideoDecodeLinuxGL",
      "AcceleratedVideoDecodeLinuxGL",
      "VaapiOnNvidiaGPUs",
      "PlatformHEVCDecoderSupport",
    ].join(","),
  );
}

/**
 * One app per data directory. E2E runs opt out: each test drives its own
 * install in its own directory, and the lock is per user-data dir, so a
 * developer's running app would otherwise make every test quit on launch.
 */
const gotLock =
  process.env.TOP_E2E_NO_SINGLE_INSTANCE === "1" ||
  app.requestSingleInstanceLock();

if (!gotLock) {
  logShell("info", "[startup] another instance is already running, quitting");
  app.quit();
} else {
  /** True while startup is deciding which window to show. */
  let routing = true;

  setupCrashReporting();

  app.on("second-instance", () => {
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID);
    setupAnalytics(isInstallingUpdate);
    void reportPreviousNativeCrashes();
    setupMemoryReporting(userWindows);

    // No main window yet: it is created when there is a server to show it.
    // Creating it here left a hidden window alive for the whole session, so
    // `window-all-closed` never fired and closing onboarding left the process
    // running with nothing on screen.
    registerIPC();
    setupMenu();
    setupTray();
    setupUpdates();
    forwardRuntimeEvents();
    resumeRemoteAfterHelperCrash();

    const onDisplaysChanged = () => {
      repositionPresentWindows();
      notifyMonitorsChanged();
      void syncScreens();
    };
    screen.on("display-added", onDisplaysChanged);
    screen.on("display-removed", onDisplaysChanged);
    screen.on("display-metrics-changed", onDisplaysChanged);

    const firstLaunch = !getSettings().mode;
    try {
      const destination = await startupRoute();
      captureEvent("studio_launched", {
        destination,
        first_launch: firstLaunch,
        auto_start_runtime: getSettings().autoStartRuntime ?? null,
        remote_access: getSettings().remoteAccess ?? null,
      });
      void refreshAnalyticsIdentity();
      logShell(
        "info",
        `[startup] app ${app.getVersion()}, electron ${process.versions.electron}, ${process.platform}-${process.arch}, root ${runtimeRoot()}`,
      );
      logShell("info", `[startup] showing ${destination}`);
    } finally {
      routing = false;
    }
    void openScreensOnLaunch();
    startAutoRecording();
    void checkAtLaunch();

    app.on("activate", () => {
      if (userWindows().length === 0) void startupRoute();
    });
  });

  // NDI's windows are hidden, and would keep an app nobody can see running
  app.on("browser-window-created", (_event, win) => {
    win.on("closed", () => {
      if (routing || process.platform === "darwin") return;
      if (userWindows().length === 0) stopAllNdi();
    });
  });

  app.on("window-all-closed", () => {
    if (routing) return;
    if (process.platform !== "darwin") app.quit();
  });

  // The runtime owns PostgreSQL, which has to be shut down cleanly or it keeps
  // its port and breaks the next launch.
  let shuttingDown = false;
  app.on("before-quit", (event) => {
    // An update install shuts the runtime down itself, then calls
    // `quitAndInstall`. Replacing that with a plain `app.quit()` here would
    // restart the app on the old version.
    if (isInstallingUpdate()) return;
    // Takes the tunnel down and clears it from the lock. Not awaited: the
    // helper also exits on its own when our end of its stdin closes.
    void helper.shutdown();
    // Saves what's recording before the local server goes
    void stopAutoRecording();
    if (shuttingDown || !runtime.isRunning) {
      void runtime.shutdown();
      return;
    }
    event.preventDefault();
    shuttingDown = true;
    closeAllPresentWindows();
    stopAllNdi();
    runtime
      .shutdown()
      .catch((err) => logShell("error", "[main] runtime shutdown failed:", err))
      .finally(() => app.quit());
  });
}

/**
 * Update a runtime already on this computer. A first download waits for the
 * user to choose a complete setup, which shows its progress.
 */
async function refreshBeforeOnboarding(): Promise<void> {
  try {
    if (!(await runtime.status()).current) return;
    const channel = getSettings().channel ?? DEFAULT_CHANNEL;
    const result = await runtime.ensure(channel, true);
    logShell(
      "info",
      `[main] runtime refreshed before onboarding: ${result.version}`,
    );
  } catch (err) {
    // Offline is the ordinary case.
    logShell("error", "[main] could not refresh the runtime:", err);
  }
}

/**
 * Start the runtime, making sure it serves the activated version.
 *
 * A server left running from the previous session (an update install quits
 * the app without always taking the server down with it) is adopted as is,
 * so a runtime update downloaded alongside an app update would only apply
 * after a second restart. Restart it onto the new version instead, unless
 * something else still holds it.
 */
async function startCurrentRuntime(): Promise<
  Awaited<ReturnType<typeof runtime.startRuntime>>
> {
  const started = await runtime.startRuntime();
  if (!started?.reused) return started;

  const status = await runtime.status().catch(() => null);
  const current = status?.current;
  if (!current || started.version === current) return started;

  logShell(
    "info",
    `[startup] adopted runtime ${started.version} but ${current} is active, restarting it`,
  );
  const stopped = (await runtime.stopRuntime().catch((err) => {
    logShell("error", "[startup] could not stop the old runtime:", err);
    return null;
  })) as { stopped?: boolean } | null;
  if (!stopped?.stopped) return started;
  return runtime.startRuntime();
}

/**
 * Decide what the user sees on launch. The runtime manager starts regardless
 * of mode: it is a small idle process.
 */
async function startupRoute(): Promise<string> {
  const settings = getSettings();

  // Nothing set up yet: onboarding owns the screen until it finishes.
  if (!settings.mode) {
    openOnboardingWindow();
    try {
      runtime.start({ source: resolveRuntimeSource() });
      void refreshBeforeOnboarding();
    } catch (err) {
      logShell("error", "[main] runtime manager unavailable:", err);
      void reportDiagnosis("startup_failed: manager unavailable", String(err));
    }
    return "onboarding";
  }

  openLoadingWindow();

  try {
    runtime.start({ source: resolveRuntimeSource() });
  } catch (err) {
    // Not fatal: cloud and self-hosted mode do not need it.
    logShell("error", "[main] runtime manager unavailable:", err);
    void reportDiagnosis("startup_failed: manager unavailable", String(err));
  }

  if (settings.mode === "local") {
    try {
      if (settings.autoStartRuntime !== false) {
        const started = await startCurrentRuntime();
        if (started?.url) {
          if (settings.remoteAccess !== false) void resumeRemoteAccess();
          showAppWindow(started.url);
          return "the app window";
        }
      }
    } catch (err) {
      logShell("error", "[main] failed to start the local runtime:", err);
      void reportDiagnosis(
        "startup_failed: local runtime",
        `${String(err)}\n\n--- runtime output ---\n${runtime.recentOutput}`,
      );
    }

    // Open before closing, so the window count never reaches zero.
    openOnboardingWindow();
    closeLoadingWindow();
    return "onboarding";
  }

  if (settings.rootUrl) {
    const { isLoggedIn, checkHost } = await import("./cloud/host");
    const { prepareHost, waitForComputer } = await import("./join");
    // A joined computer needs its tunnel first.
    const rootUrl = await prepareHost(resolveRootUrl(null)).catch(() =>
      resolveRootUrl(null),
    );

    // Check if instance is up
    if (!(await checkHost(rootUrl))) {
      const { describeConnection } = await import("./settings/connection");
      // Open before closing the loading window. Closing first leaves zero
      // windows for an instant, which fires `window-all-closed` and quits the
      // app before the replacement appears.
      openUnreachableWindow(
        describeConnection(settings, null).label,
        computerAt(rootUrl) ? "" : rootUrl,
      );
      closeLoadingWindow();
      if (computerAt(rootUrl)) {
        waitForComputer()
          .then((back) => back && startLocalInBackground(settings))
          .catch((err) => logShell("error", "[join] retrying failed:", err));
      }
      return "the unreachable screen";
    }

    // A joined computer signs everyone in by itself.
    if (computerAt(rootUrl) || (await isLoggedIn(rootUrl))) {
      showAppWindow(rootUrl);
      startLocalInBackground(settings);
      return "the app window";
    }
  }

  openOnboardingWindow();
  closeLoadingWindow();
  return "onboarding";
}

/**
 * In Online mode the local server still runs behind the scenes on a complete
 * install, so switching to Local is instant and copied organizations stay in
 * step. An unfinished offline setup carries on from where it stopped.
 */
function startLocalInBackground(settings: Settings): void {
  if (settings.pendingLocal) {
    void import("./local").then(({ resumeLocalSetup }) => resumeLocalSetup());
    return;
  }
  if (settings.autoStartRuntime !== true) return;
  void (async () => {
    try {
      const status = await runtime.status();
      if (!status.current) return;
      await runtime.startRuntime();
      logShell("info", "[main] local server started in the background");
    } catch (err) {
      logShell("error", "[main] background local server did not start:", err);
    }
  })();
}

/**
 * Bring remote access back up after a restart.
 */
async function resumeRemoteAccess(): Promise<void> {
  try {
    const status = await helper.startRemote();
    if (status.enabled && status.ticket && status.node_id) {
      await registerTicket(status.ticket, status.node_id);
    }
  } catch (err) {
    logShell("error", "[main] failed to resume remote access:", err);
  }
}

/** Helper crashes that bring remote access back, and over what window. */
const MAX_HELPER_RESUMES = 3;
const HELPER_RESUME_WINDOW_MS = 5 * 60 * 1000;

/**
 * A helper that died took the tunnel with it. Start it again if remote
 * access is meant to be on, but give up on one that dies every time.
 */
function resumeRemoteAfterHelperCrash(): void {
  let resumes: number[] = [];
  helper.on("unexpected-exit", () => {
    if (getSettings().remoteAccess === false || !runtime.url) return;
    const now = Date.now();
    resumes = resumes.filter((at) => now - at < HELPER_RESUME_WINDOW_MS);
    if (resumes.length >= MAX_HELPER_RESUMES) {
      logShell("error", "[main] helper keeps exiting; remote access is off");
      return;
    }
    resumes.push(now);
    setTimeout(() => void resumeRemoteAccess(), 1000);
  });
}

/** Relay manager events to every window showing the shell UI. */
function forwardRuntimeEvents(): void {
  const send = (channel: string, payload: unknown) => {
    // Broadcast rather than target the main window: during startup the only
    // window that exists is the loading one, and onboarding has its own too.
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send(channel, payload);
    }
  };

  runtime.on("progress", (payload) => send("runtime:progress", payload));
  runtime.on("warning", (payload) => send("runtime:warning", payload));
  runtime.on("ready", (payload) => {
    send("runtime:ready", payload);
    captureEvent("studio_runtime_ready", { version: payload?.version ?? null });
    logShell(
      "info",
      `[runtime] ready: ${payload?.version ?? "unknown version"}`,
    );
  });
  // Nothing in the UI shows these. Kept on the channel for debugging.
  runtime.on("log", (payload) => {
    send("runtime:log", payload);
    captureRuntimeLog(String(payload));
  });

  // Where the local server was last seen
  let serverUrl: string | null = null;
  // Snapshotted at the crash
  let crashedUrl: string | null = null;
  // Where the server was when its manager died, until the respawn rejoins it.
  let managerLostUrl: string | null = null;

  const giveUp = () => {
    if (serverUrl && isShowingServer(serverUrl)) backToShellUI();
  };

  runtime.on("listening", (payload: { url: string }) => {
    serverUrl = payload.url;
    send("runtime:listening", payload);
    // "Switch to Local" depends on there being a local server.
    refreshMenu();
    logShell("info", `[runtime] listening at ${payload.url}`);
    captureEvent("studio_local_server_started");
    // Deliberately no navigation: `runtime:start` hands the window over once
    // it has the final URL, and doing it here too raced that onto a stale URL.
  });

  // Both of these are the app breaking underneath the user. Reporting is
  // best-effort and deliberately not awaited: the UI still needs telling.
  runtime.on("runtime-exit", (payload) => {
    send("runtime:exit", payload);
    if (payload?.restarting) crashedUrl = serverUrl;
    else giveUp();
    const reverted = payload?.reverted_to
      ? `, reverted to ${payload.reverted_to}`
      : "";
    logShell(
      "error",
      `[runtime] exited (code ${payload?.code ?? "?"}, signal ${payload?.signal ?? "?"}${reverted})`,
    );
    captureEvent("studio_runtime_exited", {
      code: payload?.code ?? null,
      signal: payload?.signal ?? null,
      restarting: !!payload?.restarting,
      reverted_to: payload?.reverted_to ?? null,
    });
    void reportDiagnosis(
      `runtime_exit: code=${payload?.code ?? "?"} signal=${payload?.signal ?? "?"}`,
      String(payload?.detail ?? ""),
    );
  });
  runtime.on(
    "runtime-restarted",
    (payload: { url: string; port: number; version: string }) => {
      logShell("info", `[runtime] restarted at ${payload.url}`);
      captureEvent("studio_runtime_restarted", { version: payload.version });
      const previous = crashedUrl ?? payload.url;
      crashedUrl = null;
      serverUrl = payload.url;
      reloadServerWindows(previous, payload.url);
      // The helper's tunnel follows the new port by itself. Re-registering
      // is cheap and covers a tunnel that never came up the first time.
      if (previous !== payload.url && getSettings().remoteAccess !== false) {
        void resumeRemoteAccess();
      }
    },
  );

  // The manager is respawned by the client. The runtime usually survived it
  // and is rejoined as is; if it died too, the new manager starts it again,
  // on its old port when it can, and the windows need a reload.
  runtime.on("manager-restarted", () => {
    const previous = managerLostUrl;
    managerLostUrl = null;
    logShell("info", "[runtime-manager] respawned");
    if (!previous) return;

    void (async () => {
      try {
        const started = await runtime.startRuntime();
        serverUrl = started.url;
        if (!started.reused || started.url !== previous) {
          reloadServerWindows(previous, started.url);
        }
        // The tunnel lives in the helper, so it usually survived; this
        // brings it back if the runtime it pointed at did not.
        if (getSettings().remoteAccess !== false) void resumeRemoteAccess();
      } catch (err) {
        logShell(
          "error",
          "[runtime-manager] could not restore the server:",
          err,
        );
        serverUrl = previous;
        giveUp();
      }
    })();
  });

  runtime.on("runtime-restart-failed", ({ message }: { message: string }) => {
    logShell("error", `[runtime] restart failed: ${message}`);
    captureEvent("studio_runtime_restart_failed", { message });
    giveUp();
  });

  runtime.on("manager-exit", ({ code, detail, url, respawning }) => {
    send("runtime:manager-exit", { code });
    logShell(
      "error",
      `[runtime-manager] exited (code ${code}${respawning ? ", respawning" : ""})`,
      detail ?? "",
    );
    captureEvent("studio_runtime_manager_exited", { code, respawning });
    void reportDiagnosis(`manager_exit: code=${code}`, detail ?? "");
    if (respawning && url) managerLostUrl = url;
  });
}
