import { useRef } from "react";
import { MdZoomIn, MdZoomOut } from "react-icons/md";

import type { Moment } from "../moments/moments";
import { percentIn, spanOf } from "./timelineView";
import type { TimelineView } from "./useTimelineView";

const buttonClass =
  "flex h-6 cursor-pointer items-center rounded-sm px-1 text-xs text-secondary hover:bg-gray-200 hover:text-primary disabled:pointer-events-none disabled:opacity-40";

export const TimelineBar = ({
  timeline: { whole, view, isZoomed, zoomBy, panBy, showAll },
  position,
  moments,
}: {
  timeline: TimelineView;
  position: number;
  moments: Moment[];
}) => {
  const bar = useRef<HTMLDivElement>(null);
  const isInView = position >= view.from && position <= view.to;
  const anchor = isInView ? position : (view.from + view.to) / 2;
  const left = (at: number) => `${percentIn(whole, at)}%`;
  const width = (ms: number) => `${(ms / spanOf(whole)) * 100}%`;

  return (
    <div className="flex h-9 items-center border-t border-stroke bg-gray-50">
      <div className="flex w-[120px] shrink-0 items-center px-2 lg:w-(--lane-head)">
        <button
          type="button"
          title="Zoom the timeline out"
          disabled={!isZoomed}
          className={buttonClass}
          onClick={() => zoomBy(0.5, anchor)}
        >
          <MdZoomOut className="size-5" />
        </button>
        <button
          type="button"
          title="Zoom the timeline in"
          className={buttonClass}
          onClick={() => zoomBy(2, anchor)}
        >
          <MdZoomIn className="size-5" />
        </button>
        <button
          type="button"
          title="Show the whole recording"
          disabled={!isZoomed}
          className={buttonClass}
          onClick={showAll}
        >
          Fit
        </button>
      </div>
      <div
        ref={bar}
        className={`relative mr-3 h-4 min-w-0 flex-1 touch-none overflow-hidden rounded-sm bg-gray-200 ${isZoomed ? "cursor-grab active:cursor-grabbing" : ""}`}
        onPointerDown={(e) => {
          if (!isZoomed || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const box = e.currentTarget.getBoundingClientRect();
          const at =
            whole.from + ((e.clientX - box.left) / box.width) * spanOf(whole);
          if (at < view.from || at > view.to) {
            panBy(at - (view.from + view.to) / 2);
          }
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          panBy((e.movementX / bar.current!.clientWidth) * spanOf(whole));
        }}
      >
        {moments.map((moment) => (
          <div
            key={moment.at}
            className="absolute inset-y-1 rounded-[1px] bg-gray-400"
            style={{
              left: left(moment.at),
              width: `calc(${width(moment.end - moment.at)} - 1px)`,
            }}
          />
        ))}
        {isZoomed && (
          <div
            className="absolute inset-y-0 min-w-2 rounded-sm border border-blue-500 bg-blue-500/20"
            style={{ left: left(view.from), width: width(spanOf(view)) }}
          />
        )}
        <div
          className="absolute inset-y-0 w-px bg-red-500"
          style={{ left: left(position) }}
        />
      </div>
    </div>
  );
};
