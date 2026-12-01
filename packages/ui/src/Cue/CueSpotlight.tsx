import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { CueBubble, CueBubbleProps } from "./CueBubble";
import "./CueSpotlight.css";

export type CueHint = Omit<CueBubbleProps, "className"> & {
  target: string;
  /**
   * An ancestor that stays usable too, so a dialog can be filled in while
   * its submit button is the one ringed
   */
  cutout?: string;
  /** Beside it rather than below, e.g. for a tall sidebar */
  side?: "right";
  /** Right next to it, even if that covers part of the cutout */
  near?: boolean;
};

type Box = { left: number; top: number; width: number; height: number };
type Spot = { index: number; ring: Box; hole: Box; radius: number };

const RING_GAP = 4;
const BUBBLE_WIDTH = 340;
const MIN_SIDE_WIDTH = 260;
const MARGIN = 12;

const isOurs = (el: Element) => !!el.closest("[data-cue-overlay]");

const toBox = (r: DOMRect): Box => ({
  left: r.left,
  top: r.top,
  width: r.width,
  height: r.height,
});

const grow = (b: Box, by: number): Box => ({
  left: b.left - by,
  top: b.top - by,
  width: b.width + by * 2,
  height: b.height + by * 2,
});

/** Visible and not covered by something else, like a dialog */
const findTarget = (selector: string) => {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    if (isOurs(element)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (y < 0 || y > window.innerHeight || x < 0 || x > window.innerWidth) {
      return { element, rect, offscreen: true };
    }
    const top = document.elementsFromPoint(x, y).find((el) => !isOurs(el));
    if (top && (element.contains(top) || top.contains(element))) {
      return { element, rect, offscreen: false };
    }
  }
  return null;
};

const key = (s: Spot | null) =>
  s
    ? [s.index, s.ring, s.hole]
        .map((x) =>
          typeof x === "number"
            ? x
            : [x.left, x.top, x.width, x.height].map(Math.round).join(","),
        )
        .join("|")
    : "";

/**
 * Next to the hole if there's room, so nothing usable is covered. Failing
 * that, inside it but clear of the ring
 */
const placeBubble = (
  ring: Box,
  hole: Box,
  height: number,
  side?: "right",
  near?: boolean,
): React.CSSProperties => {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(BUBBLE_WIDTH, vw - MARGIN * 2);
  const centeredLeft = Math.min(
    Math.max(ring.left + ring.width / 2 - width / 2, MARGIN),
    vw - width - MARGIN,
  );
  const besideTop = Math.min(
    Math.max(ring.top + ring.height / 2 - height / 2, MARGIN),
    vh - height - MARGIN,
  );
  const holeBottom = hole.top + hole.height;
  const holeRight = hole.left + hole.width;
  const rightSpace = vw - holeRight - MARGIN * 2;
  const right = {
    top: besideTop,
    left: holeRight + MARGIN,
    width: Math.min(BUBBLE_WIDTH, rightSpace),
  };

  if (side === "right" && rightSpace >= MIN_SIDE_WIDTH) return right;
  if (near) {
    const ringBottom = ring.top + ring.height;
    if (ringBottom + MARGIN + height <= vh - MARGIN) {
      return { top: ringBottom + MARGIN, left: centeredLeft, width };
    }
    if (ring.top - MARGIN - height >= MARGIN) {
      return { top: ring.top - MARGIN - height, left: centeredLeft, width };
    }
  }
  if (holeBottom + MARGIN + height <= vh - MARGIN) {
    return { top: holeBottom + MARGIN, left: centeredLeft, width };
  }
  if (hole.top - MARGIN - height >= MARGIN) {
    return { top: hole.top - MARGIN - height, left: centeredLeft, width };
  }
  if (rightSpace >= MIN_SIDE_WIDTH) return right;
  const leftSpace = hole.left - MARGIN * 2;
  if (leftSpace >= MIN_SIDE_WIDTH) {
    const sideWidth = Math.min(BUBBLE_WIDTH, leftSpace);
    return {
      top: besideTop,
      left: hole.left - MARGIN - sideWidth,
      width: sideWidth,
    };
  }
  // Near the top, things like search results open below it. Bottom left, as
  // dialogs keep their buttons on the right
  const ringBottom = ring.top + ring.height;
  if (ring.top + ring.height / 2 < hole.top + hole.height / 2) {
    return {
      top: Math.min(holeBottom, vh) - MARGIN - height,
      left: Math.max(hole.left, 0) + MARGIN,
      width,
    };
  }
  if (ring.top - MARGIN - height >= MARGIN) {
    return { top: ring.top - MARGIN - height, left: centeredLeft, width };
  }
  return {
    top: Math.min(ringBottom + MARGIN, vh - height - MARGIN),
    left: centeredLeft,
    width,
  };
};

export type CueSpotlightProps = {
  /** Most specific first: the first one on screen is ringed */
  hints: CueHint[];
  /** Shown in the corner while none of the targets are on screen */
  fallback?: ReactNode;
  /** Points without dimming or blocking the page */
  passive?: boolean;
};

export const CueSpotlight = ({
  hints,
  fallback,
  passive,
}: CueSpotlightProps) => {
  const [spot, setSpot] = useState<Spot | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [bubbleHeight, setBubbleHeight] = useState(160);
  const hintsRef = useRef(hints);
  hintsRef.current = hints;
  const targets = hints.map((h) => h.target).join("\n");

  // Targets come and go with dialogs and routes, so look every frame
  useEffect(() => {
    let frame = 0;
    // Not "", so a step whose target is missing still clears the last ring
    let last: string | null = null;
    let scrolledTo: Element | null = null;
    const tick = () => {
      let next: Spot | null = null;
      hintsRef.current.some((hint, index) => {
        const found = findTarget(hint.target);
        if (!found) return false;
        if (found.offscreen) {
          if (scrolledTo !== found.element) {
            scrolledTo = found.element;
            found.element.scrollIntoView({
              block: "center",
              behavior: "smooth",
            });
          }
          return false;
        }
        const ring = grow(toBox(found.rect), RING_GAP);
        const cutout = hint.cutout ? found.element.closest(hint.cutout) : null;
        next = {
          index,
          ring,
          hole: cutout ? toBox(cutout.getBoundingClientRect()) : ring,
          radius:
            (parseFloat(getComputedStyle(found.element).borderTopLeftRadius) ||
              0) + RING_GAP,
        };
        return true;
      });
      const k = key(next);
      if (k !== last) {
        last = k;
        setSpot(next);
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [targets]);

  useLayoutEffect(() => {
    const height = bubbleRef.current?.offsetHeight;
    if (height && height !== bubbleHeight) setBubbleHeight(height);
  });

  // The spot can still be from the last step, which had more hints
  const hint = spot ? hints[spot.index] : undefined;
  if (!spot || !hint) {
    return fallback
      ? createPortal(<div data-cue-overlay>{fallback}</div>, document.body)
      : null;
  }

  const { ring, hole, radius } = spot;
  const { target: _t, cutout, side, near, ...bubble } = hint;
  const isCutout = !!cutout;

  const bubbleStyle = placeBubble(ring, hole, bubbleHeight, side, near);

  const holeRight = hole.left + hole.width;
  const holeBottom = hole.top + hole.height;

  return createPortal(
    // Treated like a popover, so an open dialog doesn't close when it's clicked
    <div data-cue-overlay data-slot="popover-content">
      {!passive && (
        <>
          <div
            className="ui--cue-dim"
            style={{ ...hole, borderRadius: isCutout ? 12 : radius }}
          />
          {/* Only the hole can be used */}
          <div
            className="ui--cue-blocker"
            style={{ left: 0, top: 0, right: 0, height: Math.max(hole.top, 0) }}
          />
          <div
            className="ui--cue-blocker"
            style={{ left: 0, top: holeBottom, right: 0, bottom: 0 }}
          />
          <div
            className="ui--cue-blocker"
            style={{
              left: 0,
              top: hole.top,
              width: Math.max(hole.left, 0),
              height: hole.height,
            }}
          />
          <div
            className="ui--cue-blocker"
            style={{
              left: holeRight,
              top: hole.top,
              right: 0,
              height: hole.height,
            }}
          />
        </>
      )}
      <div className="ui--cue-halo" style={{ ...ring, borderRadius: radius }} />
      <div className="ui--cue-ring" style={{ ...ring, borderRadius: radius }} />
      <div ref={bubbleRef} className="ui--cue-spot-bubble" style={bubbleStyle}>
        <CueBubble mood="tip" {...bubble} />
      </div>
    </div>,
    document.body,
  );
};
