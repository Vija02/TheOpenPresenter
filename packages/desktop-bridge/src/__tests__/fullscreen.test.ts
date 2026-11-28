import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FULLSCREEN_MESSAGE,
  FULLSCREEN_RESULT_MESSAGE,
} from "../web/presentChannel";

describe("requestWebFullscreen", () => {
  let popup: {
    closed: boolean;
    close: () => void;
    postMessage: ReturnType<typeof vi.fn>;
  };

  const reply = (data: Record<string, unknown>, source: unknown = popup) => {
    const event = new MessageEvent("message", {
      data: { type: FULLSCREEN_RESULT_MESSAGE, ...data },
    });
    // jsdom only takes a real window as the source
    Object.defineProperty(event, "source", { value: source });
    window.dispatchEvent(event);
  };

  const open = async () => {
    const screens = await import("../web/screens");
    screens.openWebWindow("http://localhost/render", "output-1");
    return screens;
  };

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 Chrome/122.0.0.0 Safari/537.36",
    );
    popup = { closed: false, close: () => {}, postMessage: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolves with the window's answer", async () => {
    const { requestWebFullscreen } = await open();
    const pending = requestWebFullscreen("output-1");
    expect(pending).not.toBeNull();

    const [message] = popup.postMessage.mock.calls[0]!;
    expect(message.type).toBe(FULLSCREEN_MESSAGE);
    reply({ requestId: "someone-else", ok: true });
    reply({ requestId: message.requestId, ok: false, reason: "TypeError" });

    await expect(pending).resolves.toEqual({
      ok: false,
      reason: "TypeError",
      delegated: true,
    });
  });

  it("ignores answers from other windows", async () => {
    const { requestWebFullscreen } = await open();
    const pending = requestWebFullscreen("output-1");
    const [message] = popup.postMessage.mock.calls[0]!;
    reply({ requestId: message.requestId, ok: true }, null);

    vi.advanceTimersByTime(8000);
    await expect(pending).resolves.toEqual({
      ok: false,
      reason: "no_response",
      delegated: true,
    });
  });

  it("waits longer than the old fixed delay for a slow answer", async () => {
    const { requestWebFullscreen } = await open();
    const pending = requestWebFullscreen("output-1");
    const [message] = popup.postMessage.mock.calls[0]!;

    vi.advanceTimersByTime(3000);
    reply({ requestId: message.requestId, ok: true });
    await expect(pending).resolves.toEqual({ ok: true, delegated: true });
  });

  it("returns null without a window", async () => {
    const { requestWebFullscreen } = await import("../web/screens");
    expect(requestWebFullscreen("output-1")).toBeNull();
  });
});
