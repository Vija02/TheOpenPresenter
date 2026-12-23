import { useMediaQuery } from "@repo/ui";
import type { CSSProperties } from "react";

export type View = {
  id: string;
  label: string;
  content: React.ReactNode;
};

type Layout = {
  grid: CSSProperties;
  main: CSSProperties;
  tile: (index: number) => CSSProperties;
  panel: CSSProperties;
};

const wideLayout = (tiles: number): Layout => {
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

const narrowLayout = (tiles: number): Layout => {
  const columns = Math.min(4, Math.max(3, tiles));
  const rows = Math.ceil(tiles / columns);
  const tileRow = `${56.25 / columns}cqw `;
  const others = `${rows} * (${56.25 / columns}cqw + 8px) + 24px`;
  return {
    grid: {
      gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`,
      gridTemplateRows: `max(80px, min(56.25cqw, 40dvh, 100cqh - (${others}))) ${tileRow.repeat(rows)}minmax(0,1fr)`,
    },
    main: { gridColumn: "1 / -1", gridRow: 1 },
    tile: (i) => ({
      gridColumn: 1 + (i % columns),
      gridRow: 2 + Math.floor(i / columns),
    }),
    panel: { gridColumn: "1 / -1", gridRow: rows + 2 },
  };
};

const lowLayout = (tiles: number): Layout => {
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
  low,
  fullscreen,
  onPick,
  onToggle,
  panel,
  panelOnPhones,
}: {
  views: View[];
  mainId: string;
  /** Too short a screen to stack anything */
  low: boolean;
  fullscreen: boolean;
  onPick: (id: string) => void;
  onToggle: () => void;
  panel: React.ReactNode;
  panelOnPhones: boolean;
}) => {
  const wide = useMediaQuery("(min-width: 64rem)");
  const tiles = views.filter((v) => v.id !== mainId);
  const layout = (low ? lowLayout : wide ? wideLayout : narrowLayout)(
    tiles.length,
  );
  return (
    <div className="min-h-0 flex-1 [container:stage/size]">
      <div
        className={`grid h-full gap-2 overflow-hidden ${fullscreen ? "bg-black" : "bg-gray-50 p-2"}`}
        style={fullscreen ? mainOnly : layout.grid}
      >
        {views.map((view) => {
          const isMain = view.id === mainId;
          return (
            <div
              key={view.id}
              data-view={isMain ? "main" : "tile"}
              className={`flex min-h-0 min-w-0 items-center justify-center [container-type:size] ${fullscreen && !isMain ? "hidden" : ""}`}
              style={
                fullscreen
                  ? undefined
                  : isMain
                    ? layout.main
                    : layout.tile(tiles.indexOf(view))
              }
            >
              <div className="group relative aspect-video w-[min(100cqw,177.78cqh)] overflow-hidden rounded-sm bg-black">
                {view.content}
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
                {views.length > 1 && !fullscreen && (
                  <span
                    className={`pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded-sm bg-black/60 px-1.5 py-0.5 text-[11px] text-white ${isMain ? "opacity-0 transition-opacity group-hover:opacity-100" : ""}`}
                  >
                    {view.label}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        <div
          className={`min-h-0 min-w-0 ${fullscreen ? "hidden" : panelOnPhones ? "" : "max-lg:hidden"}`}
          style={layout.panel}
        >
          {panel}
        </div>
      </div>
    </div>
  );
};
