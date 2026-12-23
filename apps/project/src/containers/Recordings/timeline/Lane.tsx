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
  <div className={cn("flex h-9 border-t border-stroke", className)}>
    <div className="relative z-10 flex h-full w-(--lane-head) shrink-0 items-center gap-2 border-r border-stroke bg-white px-3">
      {head}
    </div>
    <div
      className={cn("relative h-full min-w-0 flex-1", trackClassName)}
      data-lane
    >
      {children}
    </div>
  </div>
);
