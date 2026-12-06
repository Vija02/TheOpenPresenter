import { useEffect, useState } from "react";

import {
  ExternalDisplay,
  addExternalDisplaysListener,
  getExternalDisplays,
  isAvailable,
} from "../modules/top-external-display";
import type { CastPageState } from "./cast";

export { isAvailable as externalDisplaySupported };

export const EXTERNAL_DISPLAY_MESSAGE = "top-external-display";

export const MAIN_OUTPUT_ID = "1";

/** State the page reads from window.__TOP_EXTERNAL_DISPLAY__ */
export type ExternalDisplayPageState = {
  display: Pick<ExternalDisplay, "name" | "kind"> | null;
  /** The output on the TV, or null when it mirrors the phone */
  outputId: string | null;
  /** Missing where casting isn't available */
  cast?: CastPageState;
};

export const pushStateScript = (state: ExternalDisplayPageState) => `
  window.__TOP_EXTERNAL_DISPLAY__ = ${JSON.stringify(state)};
  window.dispatchEvent(new Event("top-external-display"));
  true;
`;

/** The first TV, though the module handles several */
export function useExternalDisplay() {
  const [display, setDisplay] = useState<ExternalDisplay | null>(null);
  useEffect(() => {
    let heard = false;
    const sub = addExternalDisplaysListener((next) => {
      heard = true;
      setDisplay(next[0] ?? null);
    });
    getExternalDisplays().then((first) => {
      // An event may already have brought something newer
      if (!heard) setDisplay(first[0] ?? null);
    });
    return () => sub.remove();
  }, []);
  return display;
}

// Set per render page, so never carried over from the remote's url
const RENDER_ONLY = new Set([
  "renderer",
  "preview",
  "tv",
  "hostElement",
  "hostSpec",
  "lookSample",
  "samplePlugin",
  "sampleStyle",
  "replay",
]);

const PAGE_URL =
  /^(https?:\/\/[^/?#]+)\/app\/([^/?#]+)\/([^/?#]+)[^?#]*(\?[^#]*)?/;

// Keeps the remote's search params, like the web does: they carry the proxy settings
export function renderBaseFor(pageUrl: string): string | null {
  const match = pageUrl.match(PAGE_URL);
  if (!match) return null;
  const [, origin, org, project, search = ""] = match;
  const params = search
    .slice(1)
    .split("&")
    .filter((p) => p && !RENDER_ONLY.has(p.split("=")[0]));
  const query = params.length ? `?${params.join("&")}` : "";
  return `${origin}/render/${org}/${project}${query}`;
}

/** `tv` tells the render page it's on a TV, so remotes can list it */
export const withRenderer = (base: string, outputId: string, tvName: string) =>
  `${base}${base.includes("?") ? "&" : "?"}renderer=${encodeURIComponent(outputId)}&tv=${encodeURIComponent(tvName)}`;
