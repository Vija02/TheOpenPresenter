import { DEFAULT_FONT_STACK } from "../fonts/registry";
import { Derivation } from "./derivation";
import {
  AspectRatio,
  LAYOUT_DOC_VERSION,
  LayoutDoc,
  LayoutFitMode,
} from "./document";
import {
  ElementBase,
  HostElement,
  HostSource,
  ShapeElement,
  ShapeKind,
  TextElement,
} from "./element";
import { LayoutFeed } from "./feed";
import { Effect, FillPaint, Shadow, Stroke, solidPaint } from "./paint";
import { FULL_BLEED, Rect } from "./rect";
import {
  SpanRoleStyle,
  TextFitMode,
  TextHighlight,
  TextStyle,
  TextStylePatch,
} from "./style";

export const DEFAULT_ASPECT_RATIO: AspectRatio = { width: 16, height: 9 };

const textShadow = (blur: number, color: string): Shadow => ({
  x: 0,
  y: 0,
  blur,
  spread: 0,
  color,
  inner: false,
});

/** The editor's shadow choices. It tells them apart by how many layers */
export const SHADOW_PRESETS = {
  none: [] as Shadow[],
  soft: [textShadow(0.25, "rgba(0,0,0,0.9)")],
  strong: [
    textShadow(0.25, "rgba(0,0,0,0.9)"),
    textShadow(0.5, "rgba(0,0,0,0.6)"),
  ],
} satisfies Record<string, Shadow[]>;

export const defaultTextStyle: TextStyle = {
  fontFamily: DEFAULT_FONT_STACK,
  fontSize: 6,
  fontWeight: 600,
  fontStyle: "normal",
  color: "#ffffff",
  align: "center",
  valign: "center",
  lineHeight: 1.15,
  letterSpacing: 0,
  shadows: [],
  outline: null,
  textTransform: "none",
  direction: "auto",
  padding: 0,
  paddingIsLinked: true,
  paddingTop: 0,
  paddingRight: 0,
  paddingBottom: 0,
  paddingLeft: 0,
  maxColumns: 4,
  columnGap: 3,
  highlight: null,
};

export const defaultTextHighlight = (color = "#000000"): TextHighlight => ({
  paint: solidPaint(color, 0.6),
  paddingX: 0.3,
  paddingY: 0.08,
  radius: 0,
});

/** Appearance shared by every element kind. */
export type AppearanceOptions = {
  name?: string | null;
  rect?: Rect;
  rotation?: number;
  opacity?: number;
  locked?: boolean;
  hidden?: boolean;
  hideWhenEmpty?: boolean;
  fill?: FillPaint | null;
  stroke?: Stroke | null;
  effects?: Effect[];
  radius?: number;
  clip?: boolean;
};

const baseElement = (
  id: string,
  {
    name = null,
    rect = FULL_BLEED,
    rotation = 0,
    opacity = 1,
    locked = false,
    hidden = false,
    hideWhenEmpty = false,
    fill = null,
    stroke = null,
    effects = [],
    radius = 0,
    clip = false,
  }: AppearanceOptions,
): ElementBase => ({
  id,
  name,
  rect,
  rotation,
  opacity,
  locked,
  hidden,
  hideWhenEmpty,
  fill,
  stroke,
  effects,
  radius,
  clip,
});

/** `id` is always explicit */
export type CreateTextElementOptions = AppearanceOptions & {
  id: string;
  content: string;
  fit?: TextFitMode;
  style?: TextStylePatch;
  spanRoles?: Record<string, SpanRoleStyle> | null;
};

export const createTextElement = ({
  id,
  content,
  fit = "declared",
  style,
  spanRoles = null,
  ...appearance
}: CreateTextElementOptions): TextElement => ({
  ...baseElement(id, appearance),
  type: "text",
  content,
  fit,
  style: { ...defaultTextStyle, ...style },
  spanRoles,
});

export type CreateShapeElementOptions = AppearanceOptions & {
  id: string;
  kind?: ShapeKind;
};

export const createShapeElement = ({
  id,
  kind = "rect",
  ...appearance
}: CreateShapeElementOptions): ShapeElement => ({
  ...baseElement(id, appearance),
  type: "shape",
  kind,
});

export type CreateHostElementOptions = AppearanceOptions & {
  id: string;
  source: HostSource;
  derivation?: Derivation | null;
  look?: string | null;
  followOverlay?: boolean;
};

export const createHostElement = ({
  id,
  source,
  derivation = null,
  look = null,
  followOverlay = true,
  ...appearance
}: CreateHostElementOptions): HostElement => ({
  ...baseElement(id, { clip: true, ...appearance }),
  type: "host",
  source,
  derivation,
  look,
  followOverlay,
});

export type CreateLayoutDocOptions = {
  aspectRatio?: AspectRatio;
  fitMode?: LayoutFitMode;
  elements?: LayoutDoc["elements"];
  feeds?: LayoutFeed[] | null;
};

export const createLayoutDoc = ({
  aspectRatio = DEFAULT_ASPECT_RATIO,
  fitMode = "fluid",
  elements = [],
  feeds = null,
}: CreateLayoutDocOptions = {}): LayoutDoc => ({
  version: LAYOUT_DOC_VERSION,
  aspectRatio,
  fitMode,
  elements,
  feeds,
});
