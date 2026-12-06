import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useLayerSwap } from "../useLayerSwap";

const CHROMECAST =
  "Mozilla/5.0 (Linux; Android 14.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.0 Safari/537.36 CrKey/1.56.500000";

const swap = (initial: string) =>
  renderHook(({ active }) => useLayerSwap(active), {
    initialProps: { active: initial },
  });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useLayerSwap", () => {
  it("crossfades where video can be faded", () => {
    const { result, rerender } = swap("a");
    rerender({ active: "b" });

    expect(result.current.layerStyle("b").opacity).toBe(1);
    expect(result.current.layerStyle("a").opacity).toBe(0);
    expect(result.current.layerStyle("b").transition).toContain("opacity");
    expect(result.current.cover).toBeNull();
  });

  it("dips to black on Cast, swapping under the cover", () => {
    vi.stubGlobal("navigator", { userAgent: CHROMECAST });
    vi.useFakeTimers();
    const { result, rerender } = swap("a");
    const coverOpacity = () =>
      (result.current.cover as { props: { style: { opacity: number } } }).props
        .style.opacity;

    expect(coverOpacity()).toBe(0);
    rerender({ active: "b" });

    // Cover up, old layer still showing
    expect(coverOpacity()).toBe(1);
    expect(result.current.layerStyle("a").opacity).toBe(1);

    act(() => vi.advanceTimersByTime(150));

    // Swapped while black, cover going down; layers themselves never fade
    expect(coverOpacity()).toBe(0);
    expect(result.current.layerStyle("b").opacity).toBe(1);
    expect(result.current.layerStyle("a").opacity).toBe(0);
    expect(result.current.layerStyle("b").transition).toBeUndefined();
  });

  it("lifts the cover when switched back before the swap", () => {
    vi.stubGlobal("navigator", { userAgent: CHROMECAST });
    vi.useFakeTimers();
    const { result, rerender } = swap("a");
    const coverOpacity = () =>
      (result.current.cover as { props: { style: { opacity: number } } }).props
        .style.opacity;

    rerender({ active: "b" });
    act(() => vi.advanceTimersByTime(50));
    rerender({ active: "a" });
    act(() => vi.advanceTimersByTime(500));

    expect(coverOpacity()).toBe(0);
    expect(result.current.layerStyle("a").opacity).toBe(1);
  });
});
