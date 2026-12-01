import { LAYOUT_VIDEO_STATES_KEY, VIDEO_VOLUME_KEY } from "@repo/base-types";
import {
  type LayoutDoc,
  type LayoutVideoStates,
  type Rect,
} from "@repo/layout";

import type { InkStroke } from "./ink";
import type { OfficeDeck } from "./office/types";

export type ImportType =
  | "googleslides"
  | "canva"
  | "pdf"
  | "ppt"
  | "image"
  | "custom";
export type DisplayMode = "googleslides" | "powerpoint" | "image" | "layout";

/**
 * Default display mode for each import type.
 * Used when an import has no explicit override in renderer's `displayModes`.
 */
export const DEFAULT_DISPLAY_MODE_BY_TYPE: Record<ImportType, DisplayMode> = {
  googleslides: "googleslides",
  canva: "image",
  pdf: "image",
  ppt: "image",
  image: "image",
  custom: "layout",
};

/** Whether a PowerPoint import carries the slideshow data to play animations.
 * Old ones doesn't
 */
export const hasOfficeSlideshow = (
  importData: ImportData,
): importData is PptImportData & { office: OfficeDeck } =>
  importData.type === "ppt" && !!importData.office;

// Missing durations mean an older import, which may have animations
export const isStaticGoogleSlides = (importData: GoogleSlidesImportData) => {
  const slideCount = importData.slideIds.length;
  const allZero = (values: number[] | undefined) =>
    values?.length === slideCount && values.every((x) => x === 0);
  return (
    slideCount > 0 &&
    allZero(importData.slideClickCounts) &&
    allZero(importData.slideTransitionDurations) &&
    allZero(importData.slideAutoplayDurations) &&
    importData.thumbnailLinks.length === slideCount &&
    importData.thumbnailLinks.every(Boolean)
  );
};

export const getEffectiveDisplayMode = (
  importData: ImportData,
  displayModes: Record<string, DisplayMode> | undefined,
): DisplayMode => {
  const chosen = displayModes?.[importData.importId];
  if (chosen === "powerpoint" && !hasOfficeSlideshow(importData)) {
    return "image";
  }
  if (chosen) return chosen;
  if (hasOfficeSlideshow(importData)) return "powerpoint";
  if (importData.type === "googleslides" && isStaticGoogleSlides(importData)) {
    return "image";
  }
  return DEFAULT_DISPLAY_MODE_BY_TYPE[importData.type];
};

/** Display modes that play builds and transitions, so clicks count */
export const isAnimatedDisplayMode = (mode: DisplayMode) =>
  mode === "googleslides" || mode === "powerpoint";

/**
 * Base import data - all imports have these properties
 */
export interface BaseImportData {
  /** Unique ID for this import */
  importId: string;
  /** Human-readable name for this import */
  name?: string;
  /** Used to detect when data changes (e.g., when we refetch) */
  fetchId: string;
  /** Type of import */
  type: ImportType;
  /** Links to the preview images, indexed by slide index within this import */
  thumbnailLinks: string[];
  /**
   * The number of clicks/animations per slide within this import.
   * Index corresponds to slide index, value is the click count for that slide.
   * A value of 0 means no animations (just show slide, then move to next).
   */
  slideClickCounts: number[];
  /**
   * Stable IDs for each slide within this import.
   * For Google Slides: extracted Google ObjectIds.
   * For PDF/PPT: generated at import time (e.g., "0", "1", "2").
   */
  slideIds: string[];
  speakerNotes?: string[];
  /** Media name of the PDF that was uploaded as part of this import */
  pdfMediaName?: string;
  /** Whether this import is currently being fetched/processed */
  _isFetching?: boolean;
  /** If replacing an existing import, shows the id */
  replaceImportId?: string;
}

export interface GoogleSlidesImportData extends BaseImportData {
  type: "googleslides";
  /** The Google presentation objectId */
  presentationId: string;
  /** The stored Google connection it was imported with */
  googleConnectionId?: string | null;
  /** The embed HTML, as media */
  htmlMediaName?: string;
  /** @deprecated Read until `upgrade__v1_3_slides_html_media` moves it */
  html?: string;
  /** Similar to slideClickCounts but for slide transition duration */
  slideTransitionDurations?: number[];
  /** Similar to slideClickCounts but for each slide's on-click step durations */
  slideClickDurations?: number[][];
  /** Similar to slideClickCounts but to indicate if there's an element that plays directly. 0 means none */
  slideAutoplayDurations?: number[];
  /** The slide's videos, drawn over it as a layout doc */
  slideVideoDocs?: Record<string, LayoutDoc>;
  /** Steps of the slides with videos, keyed by local slide index */
  slideVideos?: Record<string, SlideVideoSteps>;
  /** Slide size, in the units Google positions videos in */
  slideSize?: { width: number; height: number };
  /** Drive videos on the slides. Each joins `slideVideoDocs` once downloaded */
  driveVideos?: DriveSlideVideo[];
}

export interface SlideVideoSteps {
  /**
   * The embed's own steps on the slide. `slideClickCounts` is what we navigate
   * by, and adds one step per "Play (manually)" video after these, which the
   * embed knows nothing about
   */
  embedClicks: number;
  /**
   * The step each video starts on, by element id: 0 on entering the slide
   * ("Play automatically"), up to `embedClicks` for "Play on click", past it
   * for "Play manually"
   */
  startClicks: Record<string, number>;
}

/**
 * - `needsAccess`: our `drive.file` token can't read it until the user picks it
 * - `downloading`: being copied into our media
 * - `ready`: in `slideVideoDocs`
 * - `failed`: see `error`; picking it again retries
 */
export type DriveVideoStatus =
  | "needsAccess"
  | "downloading"
  | "ready"
  | "failed";

export interface DriveSlideVideo {
  fileId: string;
  title: string | null;
  /** Local slide index */
  slideIndex: number;
  elementId: string;
  rect: Rect;
  status: DriveVideoStatus;
  error: string | null;
}

export interface CanvaImportData extends BaseImportData {
  type: "canva";
  designId: string;
  connectionId?: string;
}

export interface PdfImportData extends BaseImportData {
  type: "pdf";
}

export interface PptImportData extends BaseImportData {
  type: "ppt";
  /** Shapes, sprites and animations captured from PowerPoint for the web */
  office?: OfficeDeck;
  /** Converted by this computer's PowerPoint, or by Office Online */
  source?: "local" | "online";
  /** A file on a Studio computer, re-imported when it's saved */
  linkedFile?: LinkedFile;
  /** Same as `GoogleSlidesImportData` */
  slideTransitionDurations?: number[];
  slideClickDurations?: number[][];
  slideAutoplayDurations?: number[];
}

/** What the client sends to link an import to a file */
export interface LinkRequest {
  path: string;
  /** Endpoint id of the computer that has the file and watches it */
  watchedBy: string;
}

export interface LinkedFile extends LinkRequest {
  /** Of the bytes this import was made from */
  sha256: string;
  /** The copy uploaded for this import */
  mediaName: string;
  /** Why the last re-import failed */
  error?: string;
}

export interface ImageImportData extends BaseImportData {
  type: "image";
}

export interface CustomImportData extends BaseImportData {
  type: "custom";
  docs: LayoutDoc[];
}

export type ImportData =
  | GoogleSlidesImportData
  | CanvaImportData
  | PdfImportData
  | PptImportData
  | ImageImportData
  | CustomImportData;

// ============================================================================
// Plugin Data Types
// ============================================================================

/**
 * Main plugin data stored in Yjs
 */
export type PluginBaseData = {
  /** Map of importId -> ImportData */
  imports: Record<string, ImportData>;

  /**
   * Ordered list of slide references in format "importId:slideIndex"
   */
  slideOrder: string[];
};

// ============================================================================
// Renderer Data Types
// ============================================================================

export type AutoplayState = {
  /**
   * Indicates whether autoplay behaviour is enabled for the renderer.
   */
  enabled: boolean;
  /**
   * The duration (in milliseconds) between slide transitions while autoplay is enabled.
   */
  loopDurationMs: number;
};

export type PluginRendererData = {
  currentSlideIndex: number | null;
  currentClickCount: number | null;
  /** When should the current transition ends so we can calculate what to do on next */
  transitionEndsAt?: number;
  /** Track this so we can apply specific behavior */
  isTransitioningBackwards?: boolean;
  /**
   * Epoch timestamp (in milliseconds) of when the slide was last clicked.
   * Used to calculate things like autoplay without relying on timers.
   */
  lastClickTimestamp: number | null;
  /**
   * Autoplay configuration
   */
  autoplay?: AutoplayState;
  /**
   * Per-import display mode, keyed by importId.
   */
  displayModes?: Record<string, DisplayMode>;

  /** Speaker's pencil/highlight marks, kept per slide. Keyed by slide ref */
  ink?: Record<string, InkStroke[]>;

  [LAYOUT_VIDEO_STATES_KEY]?: LayoutVideoStates;
  [VIDEO_VOLUME_KEY]?: number;
};

// ============================================================================
// Helper Types
// ============================================================================

export interface SlideReference {
  importId: string;
  slideIndex: number;
}

export interface ResolvedSlide {
  importData: ImportData;
  rawRef: string;
  ref: SlideReference;
  globalSlideIndex: number;
  localSlideIndex: number;
  thumbnailUrl: string;
  clickCount: number;
}
