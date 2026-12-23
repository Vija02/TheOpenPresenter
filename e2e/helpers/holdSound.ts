import type { Page } from "@playwright/test";

/** Holds sound back until Play is used, as strict browsers do, so recordings open paused */
export const holdSound = (page: Page) =>
  page.addInitScript(() => {
    let touched = false;
    window.addEventListener(
      "pointerdown",
      (e) => {
        if ((e.target as Element).closest?.('[title^="Play"]')) touched = true;
      },
      true,
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === " ") touched = true;
      },
      true,
    );
    const held = () => !touched && !(window as any).__allowSound;
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (held()) void super.suspend();
      }
      get state() {
        return held() ? "suspended" : super.state;
      }
      resume() {
        return held() ? new Promise<void>(() => {}) : super.resume();
      }
    };
  });
