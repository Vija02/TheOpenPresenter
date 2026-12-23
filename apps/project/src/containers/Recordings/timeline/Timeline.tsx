import { formatDuration } from "@repo/lib";
import { useEffect, useRef, useState } from "react";
import { MdExpandMore, MdGraphicEq } from "react-icons/md";

import { MixMenu } from "../audio/MixMenu";
import type { Audio } from "../audio/useAudio";
import { KINDS } from "../format";
import type { Moment } from "../moments/moments";
import type { LoadedReplay } from "../useReplay";
import { AudioLanes } from "./AudioLanes";
import { Lane } from "./Lane";
import { TimelineBar } from "./TimelineBar";
import { Waveform } from "./Waveform";
import { percentIn, spanOf, ticks } from "./timelineView";
import type { TimelineView } from "./useTimelineView";

/** Each seek rebuilds the replay, so dragging seeks this often at most */
const DRAG_SEEK_MS = 150;
const TOUCH_SLOP_PX = 8;
const LABEL_WIDTH = 90;

const useWidth = (ref: React.RefObject<HTMLElement | null>) => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry!.contentRect.width),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

export const Timeline = ({
  timeline,
  position,
  moments,
  current,
  changes,
  audio,
  channelsOpen,
  onChannelsOpenChange,
  compact,
  onSeek,
}: {
  timeline: TimelineView;
  position: number | null;
  moments: Moment[];
  current: number;
  changes: LoadedReplay["changes"];
  audio: Audio | null;
  channelsOpen: boolean;
  onChannelsOpenChange: (open: boolean) => void;
  compact: boolean;
  onSeek: (at: number) => void;
}) => {
  const { whole, view, isZoomed, zoomBy, panBy } = timeline;
  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const width = useWidth(area);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const lastSeek = useRef(0);
  /** Where a finger landed, until it's clear it isn't scrolling */
  const touch = useRef<{ x: number; y: number } | null>(null);
  const shown = dragAt ?? position ?? whole.from;
  const left = (at: number) => `${percentIn(view, at)}%`;

  const timeAt = (clientX: number) => {
    const box = area.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    return view.from + ratio * spanOf(view);
  };
  const drag = (clientX: number, final: boolean) => {
    const at = timeAt(clientX);
    setDragAt(final ? null : at);
    if (final || Date.now() - lastSeek.current >= DRAG_SEEK_MS) {
      lastSeek.current = Date.now();
      onSeek(at);
    }
  };
  const isDragging = (e: React.PointerEvent) =>
    e.currentTarget.hasPointerCapture(e.pointerId);

  const onWheel = useRef<(e: WheelEvent) => void>(() => {});
  onWheel.current = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.005), timeAt(e.clientX));
      return;
    }
    const by = e.shiftKey ? e.deltaX || e.deltaY : e.deltaX;
    if (!isZoomed || Math.abs(by) < Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
    e.preventDefault();
    panBy((by / Math.max(1, width)) * spanOf(view));
  };
  useEffect(() => {
    const el = root.current!;
    const listener = (e: WheelEvent) => onWheel.current(e);
    // React's own can't stop the page zooming
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, []);

  const heardParts = (
    audio?.on.length ? audio.on : (audio?.device?.tracks.slice(0, 1) ?? [])
  ).flatMap((t) => t.parts);

  return (
    <div
      ref={root}
      className="border-t border-stroke"
      style={
        {
          "--lane-head": channelsOpen && audio ? "300px" : "120px",
        } as React.CSSProperties
      }
    >
      <div className="max-h-[42dvh] overflow-y-auto overflow-x-hidden">
        <div
          className="relative select-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (!(e.target as Element).closest("[data-lane]")) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            touch.current =
              e.pointerType === "touch" ? { x: e.clientX, y: e.clientY } : null;
            if (!touch.current) drag(e.clientX, false);
          }}
          onPointerMove={(e) => {
            if (!isDragging(e)) return;
            if (touch.current) {
              const across = Math.abs(e.clientX - touch.current.x);
              const down = Math.abs(e.clientY - touch.current.y);
              if (across < TOUCH_SLOP_PX || across < down) return;
              touch.current = null;
            }
            drag(e.clientX, false);
          }}
          onPointerUp={(e) => {
            if (!isDragging(e)) return;
            const down = touch.current
              ? Math.abs(e.clientY - touch.current.y)
              : 0;
            // A swipe where there was nothing to scroll
            if (down < TOUCH_SLOP_PX) drag(e.clientX, true);
          }}
          onPointerCancel={() => setDragAt(null)}
        >
          <div className="sticky top-0 z-20 bg-white **:data-lane:cursor-pointer **:data-lane:touch-none">
            <Lane
              className="h-[68px] border-t-0 [&>:first-child]:hidden lg:[&>:first-child]:flex"
              trackClassName="overflow-hidden"
              head={
                <div className="flex h-full flex-col text-xs font-medium text-secondary">
                  <span className="mt-5 leading-7">Moments</span>
                  <span className="text-[10px] font-normal leading-4 text-tertiary">
                    Activity
                  </span>
                </div>
              }
            >
              <div
                className="size-full"
                role="slider"
                aria-label="Position"
                aria-valuemin={0}
                aria-valuemax={Math.round(spanOf(whole) / 1000)}
                aria-valuenow={Math.round((shown - whole.from) / 1000)}
                aria-valuetext={formatDuration(shown - whole.from)}
              >
                {ticks(whole, view, width / LABEL_WIDTH).map((tick) => (
                  <span
                    key={tick.elapsed}
                    className="absolute top-0 h-5 border-l border-stroke pl-1 text-[10px] leading-5 tabular-nums text-tertiary"
                    style={{ left: left(tick.at) }}
                  >
                    {formatDuration(tick.elapsed)}
                  </span>
                ))}
                {moments.map((moment, i) => {
                  // Clipped to the view, so its name stays readable
                  const start = Math.max(moment.at, view.from);
                  const end = Math.min(moment.end, view.to);
                  if (end <= start) return null;
                  return (
                    <span
                      key={moment.at}
                      title={moment.title}
                      className={`absolute top-5 h-7 truncate rounded-sm border px-1.5 text-xs leading-[26px] ${
                        i === current
                          ? "border-blue-400 bg-blue-100 text-blue-900"
                          : "border-stroke bg-gray-100 text-secondary"
                      }`}
                      style={{
                        left: left(start),
                        width: `calc(${((end - start) / spanOf(view)) * 100}% - 1px)`,
                      }}
                    >
                      {moment.title}
                    </span>
                  );
                })}
                {changes.map((change, i) =>
                  change.at < view.from || change.at > view.to ? null : (
                    <span
                      key={i}
                      title={change.activities.map((a) => a.label).join(", ")}
                      className="absolute bottom-1 h-2.5 w-[2px] rounded-full"
                      style={{
                        left: left(change.at),
                        backgroundColor:
                          KINDS[change.activities[0]!.kind].color,
                      }}
                    />
                  ),
                )}
                <Playhead left={left(shown)} />
              </div>
            </Lane>
          </div>

          {audio?.device && (
            <div className="**:data-lane:cursor-pointer **:data-lane:touch-pan-y">
              <Lane
                className="h-10"
                head={
                  <>
                    <button
                      type="button"
                      aria-expanded={channelsOpen}
                      title={channelsOpen ? "Hide channels" : "Show channels"}
                      className="-ml-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-sm py-1 pr-1 text-xs font-medium text-secondary hover:text-primary"
                      onClick={() => onChannelsOpenChange(!channelsOpen)}
                    >
                      <MdExpandMore
                        className={`size-4 shrink-0 transition-transform ${channelsOpen ? "" : "-rotate-90"}`}
                      />
                      <MdGraphicEq className="size-4 shrink-0" />
                      <span className="truncate">
                        {channelsOpen ? audio.device.label : "Audio"}
                      </span>
                    </button>
                    {channelsOpen && (
                      <div className="ml-auto shrink-0">
                        <MixMenu
                          mixes={audio.mixes}
                          edited={audio.edited}
                          channels={audio.channels}
                        />
                      </div>
                    )}
                  </>
                }
              >
                <Waveform
                  parts={heardParts}
                  from={view.from}
                  to={view.to}
                  dim={!audio.heard}
                />
              </Lane>
              {channelsOpen && (
                <AudioLanes audio={audio} view={view} position={position} />
              )}
            </div>
          )}

          <div
            ref={area}
            className="pointer-events-none absolute inset-y-0 left-0 right-0 z-0 overflow-hidden lg:left-(--lane-head)"
          >
            <Playhead left={left(shown)} />
          </div>
        </div>
      </div>
      {!compact && (
        <TimelineBar timeline={timeline} position={shown} moments={moments} />
      )}
    </div>
  );
};

const Playhead = ({ left }: { left: string }) => (
  <div
    className="pointer-events-none absolute inset-y-0 w-px bg-red-500"
    style={{ left }}
  />
);
