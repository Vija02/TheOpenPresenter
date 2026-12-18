import { type IpcMainInvokeEvent, ipcMain } from "electron";

import { runtime } from "../runtime/client";
import type { ScreenSource } from "../screens/config";
import { sourceBase } from "../screens/sources";
import { sameHost } from "../settings/host";
import { logShell } from "../shell/log";
import { isAllowedAppUrl, isShellPage } from "../shell/origins";
import { autoRecorder, refreshAutoRecording } from "./index";
import {
  getRules,
  knownSetups,
  projectSession,
  removeRule,
  saveRule,
  setSession,
} from "./rules";
import { listScopes } from "./server";

function handle<A extends unknown[], R>(
  channel: string,
  allowed: (url: string) => boolean,
  fn: (event: IpcMainInvokeEvent, ...args: A) => R,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!allowed(event.senderFrame?.url ?? "")) {
      throw new Error(`${channel} isn't available to this page.`);
    }
    return fn(event, ...(args as A));
  });
}

const shell = (url: string) => isShellPage(url);
const appOrShell = (url: string) => isAllowedAppUrl(url) || isShellPage(url);

const sourceOf = (event: IpcMainInvokeEvent): ScreenSource => {
  const origin = new URL(event.senderFrame!.url).origin;
  return runtime.url && sameHost(origin, runtime.url)
    ? { kind: "local" }
    : { kind: "remote", host: origin };
};

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

export function registerAutoRecordIPC(): void {
  handle("autoRecord:rules", shell, () => getRules());
  handle("autoRecord:status", shell, () => autoRecorder.status());
  handle("audio:setups", appOrShell, () => knownSetups());
  handle("autoRecord:scopes", shell, () => listScopes());
  handle("autoRecord:save-rule", shell, (_event, rule: unknown) => {
    const saved = saveRule(rule);
    refreshAutoRecording();
    return saved;
  });
  handle("autoRecord:remove-rule", shell, (_event, id: unknown) => {
    if (typeof id === "string") removeRule(id);
    refreshAutoRecording();
  });

  handle(
    "audio:project-recording",
    isAllowedAppUrl,
    (event, projectId: unknown) => {
      if (!isText(projectId, 100)) throw new Error("Which project?");
      const source = sourceOf(event);
      const session = projectSession(source, projectId);
      if (!session) return null;
      const status = autoRecorder
        .status()
        .devices.find(
          (d) =>
            d.deviceId === session.what.deviceId && d.projectId === projectId,
        );
      const base = sourceBase(source);
      return {
        deviceId: session.what.deviceId,
        deviceName: session.what.deviceName,
        channels: session.what.channels,
        sourceId: base
          ? autoRecorder.sourceId(base, projectId, session.what.deviceId)
          : null,
        status: status ?? null,
      };
    },
  );
  handle(
    "audio:set-project-recording",
    isAllowedAppUrl,
    async (event, input: unknown) => {
      const { projectId, projectName, device } = (input ?? {}) as {
        projectId?: unknown;
        projectName?: unknown;
        device?: { id?: unknown; name?: unknown; channels?: unknown } | null;
      };
      if (!isText(projectId, 100)) throw new Error("Which project?");
      if (device && !isText(projectName, 500))
        throw new Error("Which project?");
      const source = sourceOf(event);
      setSession(
        source,
        { id: projectId, name: String(projectName ?? "") },
        device
          ? {
              deviceId: device.id,
              deviceName: device.name,
              channels: device.channels,
            }
          : null,
      );
      // Offline it's added once the project records instead
      const base = sourceBase(source);
      if (
        base &&
        device &&
        isText(device.id, 500) &&
        isText(device.name, 500)
      ) {
        await autoRecorder
          .register(base, projectId, device.id, device.name)
          .catch((err) => logShell("warn", "[auto-record] couldn't add:", err));
      }
      refreshAutoRecording();
    },
  );
}
