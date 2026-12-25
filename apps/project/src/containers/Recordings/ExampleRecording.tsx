import { cn } from "@repo/ui";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  PiMicrophone,
  PiMonitor,
  PiPlayCircle,
  PiPlayFill,
  PiVideoCamera,
} from "react-icons/pi";

const MOMENTS = [
  { at: "00:00", title: "Welcome" },
  { at: "04:12", title: "Amazing Grace", current: true },
  { at: "21:35", title: "Sermon" },
  { at: "58:20", title: "Closing song" },
];

// Percentages along the timeline
const SCREEN_BLOCKS = [
  { left: 0, width: 6 },
  { left: 7, width: 26 },
  { left: 34, width: 55 },
  { left: 90, width: 10 },
];
const PLAYHEAD = 18;

const WAVE = Array.from(
  { length: 72 },
  (_, i) => 25 + Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37)) * 70,
);

// Illustrative only: shows what a recording looks like
export const ExampleRecording = () => (
  <div
    aria-hidden
    className="rounded-sm border border-stroke bg-gradient-to-br from-surface-secondary to-surface-primary p-5 lg:p-6 select-none"
  >
    <div className="flex items-center gap-2 text-xs font-medium text-secondary mb-3">
      <PiPlayCircle className="size-4" />
      Sunday Service
      <span className="ml-auto rounded-sm border border-stroke bg-surface-primary px-1.5 py-0.5 text-[10px] text-tertiary">
        example
      </span>
    </div>

    <div className="relative">
      <Screen className="text-sm sm:text-lg shadow-md" />
      <div className="absolute -bottom-3 -right-2 flex items-center gap-1.5 rounded-sm border border-stroke bg-surface-primary shadow-md px-2 py-1.5 text-[10px] text-secondary">
        <PiVideoCamera className="size-4" />
        Camera
      </div>
    </div>

    <Timeline className="mt-6">
      <Track icon={PiMicrophone}>
        <span className="absolute inset-0 flex items-center gap-px">
          {WAVE.map((height, i) => (
            <span
              key={i}
              className="flex-1 bg-blue-500"
              style={{ height: `${height}%` }}
            />
          ))}
        </span>
      </Track>
    </Timeline>
    <Moments className="mt-3 text-sm" rowClassName="py-2" />
  </div>
);

/** Without the camera and audio */
export const ExampleScreenRecording = () => (
  <div
    aria-hidden
    className="stack-col items-stretch gap-2 rounded-md bg-surface-primary p-2 select-none"
  >
    <Screen className="px-2 text-[11px]" />
    <Timeline />
    <Moments className="text-xs" rowClassName="py-1" />
  </div>
);

const Screen = ({ className }: { className: string }) => (
  <div
    className={cn(
      "aspect-video rounded-sm bg-gradient-to-br from-gray-700 to-gray-900 flex flex-col items-center justify-center text-center px-3",
      className,
    )}
  >
    <p className="text-white font-semibold leading-snug">
      Amazing grace, how sweet the sound
      <br />
      That saved a wretch like me
    </p>
  </div>
);

const Timeline = ({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) => (
  <div
    className={cn(
      "rounded-sm border border-stroke bg-surface-primary overflow-hidden",
      className,
    )}
  >
    <div className="flex items-center gap-2 px-3 py-2 text-xs text-secondary tabular-nums">
      <PiPlayFill className="size-3.5 text-primary" />
      12:36 / 1:10:00
    </div>
    <Track icon={PiMonitor}>
      {SCREEN_BLOCKS.map(({ left, width }) => (
        <span
          key={left}
          className="absolute inset-y-1.5 rounded-sm bg-blue-200"
          style={{ left: `${left}%`, width: `${width}%` }}
        />
      ))}
    </Track>
    {children}
  </div>
);

const Moments = ({
  className,
  rowClassName,
}: {
  className: string;
  rowClassName: string;
}) => (
  <div
    className={cn(
      "rounded-sm border border-stroke bg-surface-primary overflow-hidden",
      className,
    )}
  >
    {MOMENTS.map(({ at, title, current }) => (
      <div
        key={at}
        className={cn(
          "flex items-baseline gap-3 border-l-4 px-3",
          rowClassName,
          current
            ? "border-l-blue-500 bg-blue-50 font-medium"
            : "border-l-transparent",
        )}
      >
        <span className="w-10 shrink-0 text-xs tabular-nums text-secondary">
          {at}
        </span>
        <span className="truncate">{title}</span>
      </div>
    ))}
  </div>
);

const Track = ({
  icon: Icon,
  children,
}: {
  icon: IconType;
  children: ReactNode;
}) => (
  <div className="flex h-8 border-t border-stroke">
    <span className="flex w-9 shrink-0 items-center justify-center border-r border-stroke text-secondary">
      <Icon className="size-4" />
    </span>
    <div className="relative min-w-0 flex-1">
      {children}
      <span
        className="absolute inset-y-0 w-0.5 bg-red-500"
        style={{ left: `${PLAYHEAD}%` }}
      />
    </div>
  </div>
);
