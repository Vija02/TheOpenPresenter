import { CSSProperties } from "react";

import { TextHighlight } from "../../schema/style";
import { toCssText } from "./annotation";

/** One box per line. Must match between the measure and both render layers */
export const highlightStyle = (
  highlight: TextHighlight,
  painted = false,
): CSSProperties => ({
  // The layer takes the opacity, so overlapping bars don't darken
  backgroundColor: painted ? highlight.paint.color : undefined,
  padding: `${highlight.paddingY}em ${highlight.paddingX}em`,
  borderRadius: painted ? `${highlight.radius}em` : undefined,
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
});

export const highlightLayerStyle = (
  highlight: TextHighlight,
): CSSProperties => ({
  position: "absolute",
  inset: 0,
  opacity: highlight.paint.opacity,
  pointerEvents: "none",
  WebkitTextFillColor: "transparent",
  WebkitTextStroke: 0,
  textShadow: "none",
});

export const highlightHtml = (html: string, highlight: TextHighlight) =>
  html === ""
    ? html
    : `<span style="${toCssText(highlightStyle(highlight))}">${html}</span>`;
