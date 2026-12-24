import type { CSSProperties } from "react";
import { MdFullscreen, MdFullscreenExit } from "react-icons/md";

import { Buffering } from "./Buffering";

export type View = {
  id: string;
  label: string;
  /** Nothing to see from it at the moment */
  idle?: boolean;
  content: React.ReactNode;
};

/** `low`: too short to stack anything, such as a phone on its side */
export type PageLayout = "wide" | "low" | "phone";

type Areas = {
  grid: CSSProperties;
  main: CSSProperties;
  tile: (index: number) => CSSProperties;
  panel: CSSProperties;
};

const wideLayout = (tiles: number): Areas => {
  const rows = Math.ceil(tiles / 2);
  // Smaller when it's short, to leave the panel some room
  const tileRow = `min(${tiles === 1 ? 194 : 95}px, ${34 / Math.max(1, rows)}cqh) `;
  return {
    grid: {
      gridTemplateColumns: "minmax(0,1fr) 168px 168px",
      gridTemplateRows: `${tileRow.repeat(rows)}minmax(0,1fr)`,
    },
    main: { gridColumn: 1, gridRow: "1 / -1" },
    tile: (i) => ({
      gridColumn: tiles === 1 ? "2 / 4" : 2 + (i % 2),
      gridRow: 1 + Math.floor(i / 2),
    }),
    panel: { gridColumn: "2 / 4", gridRow: rows + 1 },
  };
};

const phoneLayout = (): Areas => ({
  grid: {
    gridTemplateColumns: "minmax(0,1fr)",
    gridTemplateRows:
      "max(80px, min(56.25cqw, 40dvh, 100cqh - 12rem)) auto minmax(0,1fr)",
  },
  main: { gridRow: 1 },
  tile: () => ({}),
  panel: { gridRow: 3 },
});

const lowLayout = (tiles: number): Areas => {
  const columns = tiles > 3 ? 2 : Math.min(1, tiles);
  const rows = Math.max(1, Math.ceil(tiles / Math.max(1, columns)));
  return {
    grid: {
      gridTemplateColumns: `minmax(0,1fr) ${"minmax(0,18cqw) ".repeat(columns)}min(260px,34cqw)`,
      gridTemplateRows: `repeat(${rows}, minmax(0,1fr))`,
    },
    main: { gridColumn: 1, gridRow: "1 / -1" },
    tile: (i) => ({
      gridColumn: 2 + (i % columns),
      gridRow: 1 + Math.floor(i / columns),
    }),
    panel: { gridColumn: columns + 2, gridRow: "1 / -1" },
  };
};

const LAYOUTS = {
  wide: wideLayout,
  phone: phoneLayout,
  low: lowLayout,
};

const mainOnly: CSSProperties = {
  gridTemplateColumns: "minmax(0,1fr)",
  gridTemplateRows: "minmax(0,1fr)",
};

/**
 * One big view, the others small. Views only ever change place through CSS:
 * moving the replay's iframe in the DOM would reload it
 */
export const Stage = ({
  views,
  mainId,
  layout,
  fullscreen,
  onPick,
  onToggle,
  onFullscreen,
  screenPicker,
  loading,
  panel,
}: {
  views: View[];
  mainId: string;
  layout: PageLayout;
  fullscreen: boolean;
  onPick: (id: string) => void;
  onToggle: () => void;
  onFullscreen: () => void;
  screenPicker: React.ReactNode;
  loading: { label?: string } | null;
  panel: React.ReactNode;
}) => {
  const phone = layout === "phone";
  const tiles = views.filter((v) => v.id !== mainId);
  const areas = LAYOUTS[layout](tiles.length);
  return (
    <div className="min-h-0 flex-1 [container:stage/size]">
      <div
        className={`grid h-full overflow-hidden ${fullscreen ? "bg-black" : phone ? "" : "gap-2 bg-gray-50 p-2"}`}
        style={fullscreen ? mainOnly : areas.grid}
      >
        {views.map((view) => {
          const isMain = view.id === mainId;
          return (
            <div
              key={view.id}
              data-view={isMain ? "main" : "tile"}
              className={`flex min-h-0 min-w-0 items-center justify-center [container-type:size] ${(fullscreen || phone) && !isMain ? "hidden" : ""} ${phone ? "bg-black" : ""}`}
              style={
                fullscreen
                  ? undefined
                  : isMain
                    ? areas.main
                    : areas.tile(tiles.indexOf(view))
              }
            >
              <div
                className={`group relative aspect-video w-[min(100cqw,177.78cqh)] overflow-hidden bg-black ${phone ? "" : "rounded-sm"}`}
              >
                {view.content}
                {isMain && loading && <Buffering label={loading.label} />}
                {/* Also keeps focus, and so the shortcuts, on this page */}
                <button
                  type="button"
                  tabIndex={isMain ? -1 : undefined}
                  aria-label={
                    isMain ? `${view.label}, in the big view` : undefined
                  }
                  title={isMain ? undefined : `Show ${view.label} big`}
                  className={`absolute inset-0 cursor-pointer ${isMain ? "outline-none" : "hover:ring-2 hover:ring-inset hover:ring-blue-500"}`}
                  onClick={(e) => {
                    if (isMain) onToggle();
                    else onPick(view.id);
                    e.currentTarget.blur();
                  }}
                />
                {views.length > 1 && !fullscreen && !phone && (
                  <span
                    className={`pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded-sm bg-black/60 px-1.5 py-0.5 text-[11px] text-white ${isMain ? "opacity-0 transition-opacity group-hover:opacity-100" : ""}`}
                  >
                    {view.label}
                  </span>
                )}
                {phone && isMain && document.fullscreenEnabled && (
                  <button
                    type="button"
                    title={fullscreen ? "Leave full screen" : "Full screen"}
                    className="absolute bottom-1 right-1 cursor-pointer rounded-sm bg-black/40 p-1.5 text-white"
                    onClick={onFullscreen}
                  >
                    {fullscreen ? (
                      <MdFullscreenExit className="size-6" />
                    ) : (
                      <MdFullscreen className="size-6" />
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {phone && !fullscreen && (views.length > 1 || !!screenPicker) && (
          <div
            className="flex items-center gap-2 border-b border-stroke px-3 py-2"
            style={{ gridRow: 2 }}
          >
            {views.length > 1 && (
              <div className="flex min-w-0 gap-2 overflow-x-auto">
                {views.map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    aria-pressed={view.id === mainId}
                    className={`max-w-44 shrink-0 cursor-pointer truncate rounded-full px-3 py-1.5 text-xs font-medium ${
                      view.id === mainId
                        ? "bg-gray-900 text-white"
                        : `bg-gray-100 ${view.idle ? "text-tertiary" : ""}`
                    }`}
                    onClick={() => onPick(view.id)}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto shrink-0">{screenPicker}</div>
          </div>
        )}
        <div
          className={`min-h-0 min-w-0 ${fullscreen ? "hidden" : ""}`}
          style={areas.panel}
        >
          {panel}
        </div>
      </div>
    </div>
  );
};
