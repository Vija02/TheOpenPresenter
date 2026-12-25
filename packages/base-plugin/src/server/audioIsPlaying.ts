import type { ObjectToTypedMap } from "@repo/lib";

import type { PluginRendererState } from "../types";

/**
 * Sets the flag behind the speaker icon in the remote's sidebar.
 * Skips unchanged values, as Yjs logs those as changes too.
 */
export const setAudioIsPlaying = (
  rendererData: Pick<ObjectToTypedMap<PluginRendererState>, "get" | "set">,
  isPlaying: boolean | undefined,
) => {
  const next = !!isPlaying;
  if (!!rendererData.get("__audioIsPlaying") === next) return;
  rendererData.set("__audioIsPlaying", next);
};
