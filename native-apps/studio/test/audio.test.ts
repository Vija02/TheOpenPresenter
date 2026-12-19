import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => unknown;

const { handlers, saved, helper } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  saved: new Map<string, unknown>(),
  helper: { path: "" },
}));

vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, fn: Handler) => handlers.set(channel, fn),
  },
  systemPreferences: { askForMediaAccess: async () => true },
}));
vi.mock("../src/main/settings/store", () => ({
  store: {
    get: (key: string) => saved.get(key) ?? null,
    set: (key: string, value: unknown) => saved.set(key, value),
  },
}));
vi.mock("../src/main/shell/origins", () => ({
  isAllowedAppUrl: (url: string) => url.startsWith("http://app/"),
  isShellPage: (url: string) => url.startsWith("file:///shell/"),
}));
vi.mock("../src/main/runtime/helper", () => ({
  HelperClient: { binaryPath: () => helper.path },
}));
vi.mock("../src/main/shell/log", () => ({ logShell: () => {} }));

const { registerAudioIPC } = await import("../src/main/audio/ipc");
const { holdDevice, releaseDevice, shareLevels } = await import(
  "../src/main/audio/monitor"
);
registerAudioIPC();

let nextId = 1;
const page = (url = "http://app/o/church") => {
  const sent: unknown[] = [];
  const sender = {
    id: nextId++,
    isDestroyed: () => false,
    once: () => {},
    on: () => {},
    send: (_channel: string, event: unknown) => sent.push(event),
  };
  return {
    sent,
    call: async (channel: string, ...args: unknown[]) =>
      handlers.get(channel)!({ sender, senderFrame: { url } }, ...args),
  };
};

describe("audio pages", () => {
  it("is only for the app's own pages and its settings", async () => {
    await page("file:///shell/screens.html").call("audio:monitor-stop");
    const p = page("http://elsewhere/");
    for (const channel of handlers.keys()) {
      await expect(p.call(channel, "x")).rejects.toThrow(/only available/);
    }
  });
});

describe.skipIf(process.platform === "win32")("monitoring", () => {
  const pages: ReturnType<typeof page>[] = [];
  const open = () => {
    const p = page();
    pages.push(p);
    return p;
  };

  beforeEach(() => {
    helper.path = join(mkdtempSync(join(tmpdir(), "audio-")), "helper.sh");
    // Stays until its stdin closes, as the real one does
    writeFileSync(
      helper.path,
      `#!/bin/sh\necho '{"event":"opened","channels":2}'\ncat >/dev/null\n`,
    );
    chmodSync(helper.path, 0o755);
  });
  afterEach(async () => {
    for (const p of pages.splice(0)) await p.call("audio:monitor-stop");
  });

  it("passes on what the helper says", async () => {
    const p = open();
    await p.call("audio:monitor-start", "XR18");
    await vi.waitFor(() =>
      expect(p.sent).toEqual([{ event: "opened", channels: 2 }]),
    );
  });

  it("gives a device to the window that asked last", async () => {
    const [a, b] = [open(), open()];
    await a.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(1));
    await b.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(b.sent).toHaveLength(1));
    expect(a.sent[1]).toEqual({
      event: "waiting",
      reason: "Another window is using this device",
    });
  });

  it("gives it back when that window is done with it", async () => {
    const [a, b] = [open(), open()];
    await a.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(1));
    await b.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(2));
    await b.call("audio:monitor-stop");
    await vi.waitFor(() =>
      expect(a.sent[2]).toEqual({ event: "opened", channels: 2 }),
    );
  });

  it("makes way for a recording, and comes back after", async () => {
    const [a, b] = [open(), open()];
    await a.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(1));
    holdDevice("XR18", "Recording for Sunday");
    await b.call("audio:monitor-start", "XR18");
    const busy = { event: "busy", reason: "Recording for Sunday" };
    expect(a.sent[1]).toEqual(busy);
    expect(b.sent).toEqual([busy]);
    // Meanwhile, the recording's levels
    shareLevels("XR18", [0.5, 0]);
    shareLevels("Other", [1, 1]);
    const levels = { event: "levels", peaks: [0.5, 0] };
    expect(a.sent[2]).toEqual(levels);
    expect(b.sent).toEqual([busy, levels]);
    releaseDevice("XR18");
    shareLevels("XR18", [0.5, 0]);
    await vi.waitFor(() =>
      expect(b.sent[2]).toEqual({ event: "opened", channels: 2 }),
    );
    expect(a.sent).toHaveLength(3);
  });

  it("tells a window already waiting for the device that it's recording", async () => {
    const [a, b] = [open(), open()];
    await a.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(1));
    await b.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(a.sent).toHaveLength(2));
    holdDevice("XR18", "Recording for Sunday");
    const busy = { event: "busy", reason: "Recording for Sunday" };
    expect(a.sent.at(-1)).toEqual(busy);
    expect(b.sent.at(-1)).toEqual(busy);
    releaseDevice("XR18");
  });

  it("kills a helper that won't let go", async () => {
    writeFileSync(
      helper.path,
      `#!/bin/sh
trap '' TERM
echo '{"event":"opened","channels":2}'
echo $$ > "${"$"}{0%.sh}.pid"
while :; do sleep 0.1; done
`,
    );
    const p = open();
    await p.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(p.sent).toHaveLength(1));
    const pid = Number(
      readFileSync(helper.path.replace(/\.sh$/, ".pid"), "utf8"),
    );
    await p.call("audio:monitor-stop");
    const alive = () => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(alive()).toBe(true);
    await vi.waitFor(() => expect(alive()).toBe(false), { timeout: 6000 });
  });

  it("doesn't start for a page that already stopped", async () => {
    const p = open();
    const starting = p.call("audio:monitor-start", "XR18");
    await p.call("audio:monitor-stop");
    await starting;
    await new Promise((r) => setTimeout(r, 200));
    expect(p.sent).toEqual([]);
  });

  it("says so and tries again when the helper dies", async () => {
    writeFileSync(helper.path, "#!/bin/sh\nexit 1\n");
    const p = open();
    await p.call("audio:monitor-start", "XR18");
    await vi.waitFor(() => expect(p.sent).toHaveLength(2), { timeout: 5000 });
  });
});
