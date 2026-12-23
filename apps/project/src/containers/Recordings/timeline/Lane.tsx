import { cn } from "@repo/ui";

export const Lane = ({
  head,
  children,
  className,
  trackClassName,
}: {
  head: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  trackClassName?: string;
}) => (
  <div
    className={cn(
      "flex h-9 flex-col border-t border-stroke lg:flex-row",
      className,
    )}
  >
    {/* Above the playhead, which on phones runs behind it */}
    <div className="relative z-10 flex h-9 shrink-0 items-center gap-2 bg-white px-3 lg:h-full lg:w-(--lane-head) lg:border-r lg:border-stroke">
      {head}
    </div>
    <div
      className={cn(
        "relative h-9 min-w-0 shrink-0 lg:h-full lg:flex-1",
        trackClassName,
      )}
      data-lane
    >
      {children}
    </div>
  </div>
);
