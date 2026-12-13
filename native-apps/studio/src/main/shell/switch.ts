import { webContents } from "electron";

import { runtime } from "../runtime/client";
import {
  type ConnectionSummary,
  describeConnection,
} from "../settings/connection";
import {
  type Mode,
  type Settings,
  getSettings,
  normalizeHost,
  resolveRootUrl,
  updateSettings,
} from "../settings/store";
import { captureEvent } from "./analytics";
import { refreshMenu } from "./menu";
import { localPageFor } from "./samePage";
import { refreshSetupBar } from "./setupBar";
import { getMainWindow, showAppWindow } from "./windows";

/**
 * Online is the account's server; Local is this computer. Switching keeps
 * both: the sign-in stays, and the local server keeps running in the
 * background so switching back is instant.
 */
export async function switchServer(
  mode: Mode,
  rootUrl?: string,
  organizationSlug?: string,
): Promise<ConnectionSummary> {
  const before = getSettings();
  const shown = getMainWindow()?.webContents.getURL() ?? "";
  const patch: Partial<Settings> = { mode };
  if (mode === "local") {
    patch.autoStartRuntime = true;
  } else if (rootUrl) {
    const { prepareHost, syncTunnel } = await import("../join");
    const label = describeConnection({ rootUrl }, null).label;
    try {
      // The helper's own message: it knows why, and says it plainly.
      const target = await prepareHost(normalizeHost(rootUrl));

      // Probe before writing anything. Committing first and failing after
      // left the app pointed at an instance that was never reachable, with
      // the only way back being the menu.
      const { checkHost } = await import("../cloud/host");
      if (!(await checkHost(target))) {
        throw new Error(
          `Could not reach ${label}. Check the address and that the instance is running.`,
        );
      }
      patch.rootUrl = target;
    } catch (err) {
      // Opening another computer's tunnel closed the one in use.
      await syncTunnel();
      throw err;
    }
  }

  // Started before the mode is saved, so a server that will not start does
  // not leave the next launch trying Local.
  if (mode === "local" && !runtime.url) {
    await runtime.startRuntime();
  }

  updateSettings(patch);
  captureEvent("studio_mode_switched", {
    from: before.mode ?? "unset",
    to: mode,
  });
  void import("../join").then(({ stopWaiting, syncTunnel }) => {
    stopWaiting();
    return syncTunnel();
  });
  // The offline setup only shows online; organization copies show anywhere.
  refreshSetupBar();

  const url = resolveRootUrl(runtime.url);
  if (!url) {
    throw new Error("That server is not available.");
  }

  const samePage =
    mode === "local" && before.mode !== "local" && before.rootUrl
      ? await localUrlFor(shown, before.rootUrl, url)
      : null;
  showAppWindow(samePage ?? url, organizationSlug);
  refreshMenu();
  const summary = describeConnection(getSettings(), runtime.url);
  // Settings may be open on another window, showing the old mode.
  for (const contents of webContents.getAllWebContents()) {
    if (!contents.isDestroyed()) contents.send("app:switched", summary);
  }
  return summary;
}

/** The page being shown online, on the local server; null if there is none. */
async function localUrlFor(
  shown: string,
  rootUrl: string,
  localUrl: string,
): Promise<string | null> {
  try {
    const { allOrganizations, hasProjectCopy } = await import(
      "../cloud/connection"
    );
    const page = localPageFor(shown, rootUrl, await allOrganizations(localUrl));
    if (!page) return null;
    const found =
      !page.project ||
      (await hasProjectCopy(
        localUrl,
        page.project.organizationSlug,
        page.project.slug,
      ));
    return new URL(found ? page.path : page.fallback, localUrl).toString();
  } catch {
    return null;
  }
}
