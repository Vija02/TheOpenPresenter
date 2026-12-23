import { useEffect, useRef } from "react";

export const SHORTCUTS: [string, string][] = [
  ["Space", "Play or pause"],
  ["← →", "Back or forward 10 seconds"],
  ["Shift ← →", "Previous or next moment"],
  ["F", "Full screen"],
  ["Ctrl scroll", "Zoom the timeline"],
];

type Actions = {
  toggle: () => void;
  jump: (by: number) => void;
  previous: () => void;
  next: () => void;
  fullscreen: () => void;
};

export const useShortcuts = (enabled: boolean, actions: Actions) => {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      // Already used, eg. to move between tabs
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [role=dialog]",
        )
      )
        return;
      // A focused button or switch acts on Space itself. Not a moment: Space
      // after picking one should play it
      if (
        e.key === " " &&
        target?.closest("button:not([data-index]), [role=switch]")
      )
        return;
      const { toggle, jump, previous, next, fullscreen } = latest.current;
      if (e.key === " ") toggle();
      else if (e.key === "ArrowLeft") (e.shiftKey ? previous : jump)(-10_000);
      else if (e.key === "ArrowRight") (e.shiftKey ? next : jump)(10_000);
      else if (e.key === "f") fullscreen();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
};
