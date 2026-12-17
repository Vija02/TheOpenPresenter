import { Skeleton } from "@repo/ui";
import { Children, ReactNode, useLayoutEffect, useRef, useState } from "react";

import { LoadMore, PagedQuery } from "./LoadMore";
import { Setlist } from "./setlistTypes";

export const SetlistCard = ({
  setlist,
  onSelect,
}: {
  setlist: Setlist;
  onSelect: () => void;
}) => (
  <div
    data-testid="ly-setlist-card"
    className="w-56 shrink-0 @xl:w-auto min-w-0 p-2 cursor-pointer rounded border border-stroke hover:bg-surface-primary-hover"
    onClick={onSelect}
  >
    <p className="font-bold overflow-hidden text-ellipsis whitespace-nowrap">
      {setlist.title}
    </p>
    {setlist.subtitle && (
      <p className="text-xs text-secondary overflow-hidden text-ellipsis whitespace-nowrap">
        {setlist.subtitle}
      </p>
    )}
    <div className="text-secondary text-sm mt-1 max-h-15 @xl:max-h-24 overflow-y-auto">
      {setlist.content.map((song) => (
        <p
          key={song.key}
          className="text-ellipsis overflow-hidden whitespace-nowrap"
        >
          - {song.title}
        </p>
      ))}
      {setlist.content.length === 0 && <p>No songs in this setlist</p>}
    </div>
  </div>
);

export const SetlistCardSkeleton = () => (
  <Skeleton className="w-56 h-28 shrink-0 @xl:w-auto" />
);

export const SetlistGrid = ({
  children,
  query,
}: {
  children: ReactNode;
  query?: PagedQuery;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);

  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;

    const measure = () => {
      const style = getComputedStyle(grid);
      setColumns(
        style.display === "grid"
          ? style.gridTemplateColumns.split(" ").length
          : 1,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  const items = Children.toArray(children);
  const fullRows = items.length - (items.length % columns);

  return (
    <div
      ref={ref}
      className="flex gap-2 overflow-x-auto pb-2 @xl:grid @xl:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] @xl:overflow-visible"
    >
      {/* Hold back a half-filled last row until the next page can complete it */}
      {query?.hasNextPage && fullRows > 0 ? items.slice(0, fullRows) : items}
      {query?.hasNextPage && (
        <div className="shrink-0 self-center px-4 @xl:col-span-full @xl:pt-2">
          <LoadMore query={query} testId="ly-setlists-load-more" />
        </div>
      )}
    </div>
  );
};
