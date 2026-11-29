// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DRAW_TIMEOUT_MS,
  LOAD_TIMEOUT_MS,
  useEmbedHealth,
} from "../useEmbedHealth";

const embedDoc = (drawn: boolean) => {
  const doc = document.implementation.createHTMLDocument();
  if (drawn) {
    doc.body.innerHTML =
      '<div class="punch-viewer-svgpage-svgcontainer"><svg></svg></div>';
  }
  return doc;
};

const health = (loaded: boolean, doc: Document | null) => {
  const ref = {
    current: {
      next: vi.fn(() => null),
      prev: vi.fn(() => null),
      goToSlide: vi.fn(),
      getDocument: vi.fn(() => doc),
    },
  };
  return renderHook(({ loaded }) => useEmbedHealth({ ref, loaded }), {
    initialProps: { loaded },
  });
};

describe("useEmbedHealth", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stays healthy once the viewer draws a slide", () => {
    const { result } = health(true, embedDoc(true));
    act(() => vi.advanceTimersByTime(DRAW_TIMEOUT_MS * 2));
    expect(result.current.failed).toBe(false);
  });

  it("fails when the embed loads but never draws", () => {
    const { result } = health(true, embedDoc(false));
    act(() => vi.advanceTimersByTime(DRAW_TIMEOUT_MS - 500));
    expect(result.current.failed).toBe(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.failed).toBe(true);
  });

  it("fails when the embed never loads", () => {
    const { result } = health(false, null);
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS));
    expect(result.current.failed).toBe(true);
  });

  it("gives a slow load the full draw time once it arrives", () => {
    const { result, rerender } = health(false, embedDoc(false));
    act(() => vi.advanceTimersByTime(LOAD_TIMEOUT_MS - 1000));
    rerender({ loaded: true });
    act(() => vi.advanceTimersByTime(DRAW_TIMEOUT_MS - 500));
    expect(result.current.failed).toBe(false);
  });
});
