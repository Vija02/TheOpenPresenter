import { app, crashReporter } from "electron";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "fs";
import { basename, join } from "path";

import { runtimeRoot } from "../settings/paths";
import { captureEvent, captureException } from "./analytics";
import { reportDiagnosis } from "./diagnostics";
import { logShell } from "./log";
import { memoryBeforeCrash } from "./memory";

function report(reason: string, detail: string): void {
  logShell("error", `[crash] ${reason}:`, detail);
  // Development crashes are ours to read in the terminal, not to report.
  if (app.isPackaged) void reportDiagnosis(reason, detail);
}

/**
 * Report crashes that nothing else catches: errors thrown in the main
 * process, and renderer or helper processes dying.
 *
 * Reasons are fixed strings so the diagnostics cooldown bounds how often each
 * kind is sent, however many distinct errors there are. The details go in
 * the bundle instead.
 */
export function setupCrashReporting(): void {
  startNativeDumps();

  const describe = (err: unknown) =>
    err instanceof Error ? (err.stack ?? err.message) : String(err);

  process.on("uncaughtException", (err) => {
    report("uncaught_exception", describe(err));
    captureException(err, { kind: "uncaught_exception" });
  });

  process.on("unhandledRejection", (reason) => {
    report("unhandled_rejection", describe(reason));
    captureException(reason, { kind: "unhandled_rejection" });
  });

  app.on("render-process-gone", (_event, contents, details) => {
    if (details.reason === "clean-exit") return;
    const memory = memoryBeforeCrash(contents);
    captureEvent("studio_render_process_gone", {
      reason: details.reason,
      exit_code: details.exitCode,
      // Origin and path only: query strings can carry tokens.
      url: safeUrl(contents.getURL()),
      ...memory,
    });
    report(
      `render_process_gone: ${details.reason}`,
      `exitCode=${details.exitCode} url=${contents.getURL()} memory=${JSON.stringify(memory)}`,
    );
  });

  app.on("child-process-gone", (_event, details) => {
    if (details.reason === "clean-exit") return;
    const memory = memoryBeforeCrash();
    captureEvent("studio_child_process_gone", {
      type: details.type,
      reason: details.reason,
      exit_code: details.exitCode,
      name: details.name ?? null,
      ...memory,
    });
    report(
      `child_process_gone: ${details.type} ${details.reason}`,
      `exitCode=${details.exitCode} name=${details.name ?? ""} service=${details.serviceName ?? ""} memory=${JSON.stringify(memory)}`,
    );
  });
}

/** Segfaults skip every JS handler: keep Crashpad minidumps instead. */
function crashDumpsDir(): string {
  return join(runtimeRoot(), "logs", "crashes");
}

function startNativeDumps(): void {
  try {
    mkdirSync(crashDumpsDir(), { recursive: true });
    app.setPath("crashDumps", crashDumpsDir());
    crashReporter.start({ uploadToServer: false });
  } catch (err) {
    logShell("error", "[crash] could not start the crash reporter:", err);
  }
}

/** `new/` holds dumps still being written. */
function findDumps(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return entry.name === "new" ? [] : findDumps(path);
      return entry.name.endsWith(".dmp") ? [path] : [];
    });
  } catch {
    return [];
  }
}

/** Dumps from earlier sessions, once each. Includes child processes. */
export async function reportPreviousNativeCrashes(): Promise<void> {
  try {
    const seenPath = join(crashDumpsDir(), "reported.json");
    let seen: string[] = [];
    try {
      const parsed = JSON.parse(readFileSync(seenPath, "utf8"));
      if (Array.isArray(parsed)) seen = parsed;
    } catch {
      // None yet, or unreadable: report again rather than never.
    }

    const dumps = findDumps(crashDumpsDir());
    const fresh = dumps.filter((path) => !seen.includes(basename(path)));
    if (fresh.length === 0) return;

    const detail = fresh
      .map((path) => {
        const stat = statSync(path, { throwIfNoEntry: false });
        return `${path} (${stat?.size ?? 0} bytes, ${stat?.mtime.toISOString() ?? "?"})`;
      })
      .join("\n");
    logShell(
      "error",
      `[crash] native crash dumps from earlier sessions:\n${detail}`,
    );

    if (app.isPackaged) {
      // Unsent: retry next launch.
      if (!(await reportDiagnosis("native_crash", detail))) return;
      captureEvent("studio_native_crash", { dumps: fresh.length });
    }

    // Only dumps still on disk, so the list shrinks as Crashpad prunes.
    writeFileSync(
      seenPath,
      JSON.stringify(dumps.map((path) => basename(path))),
    );
  } catch (err) {
    logShell("error", "[crash] could not check earlier crash dumps:", err);
  }
}

function safeUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "file:")
      return "file://" + parsed.pathname.split("/").pop();
    return parsed.origin + parsed.pathname;
  } catch {
    return "";
  }
}
