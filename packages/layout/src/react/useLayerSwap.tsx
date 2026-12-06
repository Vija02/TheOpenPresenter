import { canFadeVideo } from "@repo/lib";
import { CSSProperties, ReactNode, useEffect, useState } from "react";

const SWAP_MS = 300;

const coverStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  zIndex: 2,
  background: "#000",
  pointerEvents: "none",
  transition: `opacity ${SWAP_MS / 2}ms ease-in-out`,
};

/**
 * Crossfades between stacked layers. Where video can't be faded it dips to
 * black instead. Render `cover` above the layers.
 */
export const useLayerSwap = (activeKey: string | null) => {
  const crossfade = canFadeVideo();
  const [shownKey, setShownKey] = useState(activeKey);
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    if (crossfade) return;
    // Switched back before the swap: just lift the cover
    if (activeKey === shownKey) return setCovered(false);
    setCovered(true);
    const timeout = setTimeout(() => {
      setShownKey(activeKey);
      setCovered(false);
    }, SWAP_MS / 2);
    return () => clearTimeout(timeout);
  }, [crossfade, activeKey, shownKey]);

  const current = crossfade ? activeKey : shownKey;

  const layerStyle = (key: string): CSSProperties => ({
    position: "absolute",
    inset: 0,
    zIndex: key === current ? 1 : 0,
    opacity: key === current ? 1 : 0,
    transition: crossfade ? `opacity ${SWAP_MS}ms ease-in-out` : undefined,
  });

  const cover: ReactNode = crossfade ? null : (
    <div style={{ ...coverStyle, opacity: covered ? 1 : 0 }} />
  );

  return { layerStyle, cover };
};
