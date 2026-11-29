import { RefObject, useEffect, useState } from "react";

import { RenderViewHandle } from "./RenderView";

export const LOAD_TIMEOUT_MS = 30_000;
export const DRAW_TIMEOUT_MS = 10_000;
const POLL_MS = 250;

export const hasDrawnSlide = (doc: Document | null) =>
  !!doc?.querySelector(".punch-viewer-svgpage-svgcontainer svg");

// True once the embed never loads, or loads but never draws a slide
export const useEmbedHealth = ({
  ref,
  loaded,
}: {
  ref: RefObject<RenderViewHandle | null>;
  loaded: boolean;
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loaded, failed]);

  useEffect(() => {
    if (!loaded || failed) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      if (hasDrawnSlide(ref.current?.getDocument() ?? null)) {
        clearInterval(timer);
      } else if (Date.now() - startedAt >= DRAW_TIMEOUT_MS) {
        clearInterval(timer);
        setFailed(true);
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [loaded, failed, ref]);

  return { failed };
};
