import { Input, Switch } from "@repo/ui";
import { useMemo, useRef, useState } from "react";

import { KINDS, formatClock } from "../format";
import type { LoadedReplay } from "../useReplay";
import { useFollow } from "./useFollow";

type Filter = "all" | "screen" | "edits";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "screen", label: "On screen" },
  { value: "edits", label: "Edits" },
];

export const ActivityPanel = ({
  loaded,
  failed,
  position,
  onSeek,
}: {
  loaded: LoadedReplay | null;
  failed: boolean;
  position: number | null;
  onSeek: (at: number) => void;
}) => {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [follow, setFollow] = useState(true);
  const list = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    if (!loaded) return [];
    const term = search.trim().toLowerCase();
    return loaded.changes
      .map((change, index) => ({ ...change, index }))
      .filter((change) => {
        const onScreen = KINDS[change.activities[0]!.kind].onScreen;
        if (filter === "screen" && !onScreen) return false;
        if (filter === "edits" && onScreen) return false;
        if (!term) return true;
        return (
          change.author?.toLowerCase().includes(term) ||
          change.activities.some((a) => a.label.toLowerCase().includes(term))
        );
      });
  }, [loaded, filter, search]);

  // The change the screen is showing now
  const current = useMemo(() => {
    if (position === null) return -1;
    let found = -1;
    for (const row of rows) {
      if (row.at <= position) found = row.index;
      else break;
    }
    return found;
  }, [rows, position]);

  useFollow(list, current, follow);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-stroke p-2 [@container_stage_(max-height:20rem)]:flex-nowrap [@container_stage_(max-height:20rem)]:p-1">
        <div className="flex shrink-0 gap-1 [@container_stage_(max-height:20rem)]:-order-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={`cursor-pointer rounded-sm px-2 py-1 text-xs ${
                filter === f.value
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 hover:bg-gray-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label
          className="ml-auto flex items-center gap-1.5 text-xs text-secondary"
          title="Keep the list at what's playing"
        >
          <span className="[@container_stage_(max-height:20rem)]:sr-only">
            Follow
          </span>
          <Switch checked={follow} onCheckedChange={setFollow} />
        </label>
        <Input
          className="h-8 [@container_stage_(max-height:20rem)]:-order-1 [@container_stage_(max-height:20rem)]:min-w-0 [@container_stage_(max-height:20rem)]:flex-1"
          placeholder="Search activity"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto">
        {!loaded && (
          <p className="p-3 text-sm text-secondary">
            {failed ? "Couldn't load." : "Loading…"}
          </p>
        )}
        {loaded && rows.length === 0 && (
          <p className="p-3 text-sm text-secondary">Nothing here.</p>
        )}
        {rows.map((row) => {
          const first = row.activities[0]!;
          const Icon = KINDS[first.kind].icon;
          const isCurrent = row.index === current;
          const isPast = position !== null && row.at <= position;
          return (
            <button
              key={row.index}
              data-index={row.index}
              type="button"
              onClick={() => onSeek(row.at)}
              className={`flex w-full cursor-pointer items-start gap-2 border-b border-stroke px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${
                isCurrent ? "bg-blue-50" : ""
              } ${isPast ? "" : "opacity-60"}`}
            >
              <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-secondary">
                {formatClock(row.at)}
              </span>
              <Icon
                className="mt-0.5 size-4 shrink-0"
                style={{ color: KINDS[first.kind].color }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{first.label}</span>
                {row.activities.length > 1 && (
                  <span className="block truncate text-xs text-secondary">
                    {row.activities
                      .slice(1)
                      .map((a) => a.label)
                      .join(", ")}
                  </span>
                )}
                <span className="block text-xs text-secondary">
                  {row.closed
                    ? "While the project was closed"
                    : (row.author ?? "Automatic")}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
