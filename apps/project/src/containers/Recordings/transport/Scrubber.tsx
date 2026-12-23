import { formatDuration } from "@repo/lib";
import { useRef } from "react";

import { type Moment, snapToMoment } from "../moments/moments";
import { type Range, percentIn, spanOf } from "../timeline/timelineView";

const SNAP_PX = 8;

/** Split wherever a moment starts or ends */
const split = (whole: Range, moments: Moment[]) => {
  const edges = [
    ...new Set([
      whole.from,
      ...moments.flatMap((m) => [m.at, m.end]),
      whole.to,
    ]),
  ]
    .filter((at) => at >= whole.from && at <= whole.to)
    .sort((a, b) => a - b);
  return edges.slice(1).map((to, i) => ({ from: edges[i]!, to }));
};

export const Scrubber = ({
  whole,
  moments,
  position,
  disabled,
  onDrag,
  onSeek,
}: {
  whole: Range;
  moments: Moment[];
  position: number;
  disabled: boolean;
  onDrag: (at: number | null) => void;
  onSeek: (at: number) => void;
}) => {
  const bar = useRef<HTMLDivElement>(null);
  const timeAt = (clientX: number) => {
    const box = bar.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return snapToMoment(
      moments,
      whole.from + ratio * spanOf(whole),
      (SNAP_PX / box.width) * spanOf(whole),
    );
  };
  return (
    <div
      ref={bar}
      role="slider"
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(spanOf(whole) / 1000)}
      aria-valuenow={Math.round((position - whole.from) / 1000)}
      aria-valuetext={formatDuration(position - whole.from)}
      aria-disabled={disabled}
      className="relative h-7 cursor-pointer touch-none select-none"
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        onDrag(timeAt(e.clientX));
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          onDrag(timeAt(e.clientX));
      }}
      onPointerUp={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        onDrag(null);
        onSeek(timeAt(e.clientX));
      }}
      onPointerCancel={() => onDrag(null)}
    >
      {split(whole, moments).map((part) => (
        <div
          key={part.from}
          className="absolute top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-gray-300"
          style={{
            left: `${percentIn(whole, part.from)}%`,
            width: `max(1px, calc(${(spanOf(part) / spanOf(whole)) * 100}% - 2px))`,
          }}
        >
          <div
            className="h-full bg-blue-500"
            style={{
              width: `${Math.min(100, Math.max(0, percentIn(part, position)))}%`,
            }}
          />
        </div>
      ))}
      <div
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500"
        style={{ left: `${percentIn(whole, position)}%` }}
      />
    </div>
  );
};
