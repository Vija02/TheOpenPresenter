import { useCallback, useEffect, useRef, useState } from "react";

import { type Range, pageTo, pan, zoom } from "./timelineView";

/** The stretch of the recording the timeline shows, kept around the playhead */
export const useTimelineView = (whole: Range, position: number | null) => {
  const [zoomed, setZoomed] = useState<Range | null>(null);
  // Off once someone looks elsewhere, until the playhead is in view again
  const following = useRef(true);

  useEffect(() => {
    if (!zoomed || position === null) return;
    if (position >= zoomed.from && position <= zoomed.to) {
      following.current = true;
    } else if (following.current) {
      setZoomed(pageTo(whole, zoomed, position));
    }
  }, [whole, zoomed, position]);

  const zoomBy = useCallback(
    (factor: number, anchor: number) => {
      following.current = false;
      setZoomed((view) => {
        const next = zoom(whole, view ?? whole, factor, anchor);
        return next.from <= whole.from && next.to >= whole.to ? null : next;
      });
    },
    [whole],
  );
  const panBy = useCallback(
    (by: number) => {
      following.current = false;
      setZoomed((view) => view && pan(whole, view, by));
    },
    [whole],
  );
  const showAll = useCallback(() => setZoomed(null), []);
  const follow = useCallback(() => {
    following.current = true;
  }, []);

  return {
    whole,
    view: zoomed ?? whole,
    isZoomed: zoomed !== null,
    zoomBy,
    panBy,
    showAll,
    follow,
  };
};

export type TimelineView = ReturnType<typeof useTimelineView>;
