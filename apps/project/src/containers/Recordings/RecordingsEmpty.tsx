import recordButton from "@/assets/record-button.webp";
import recordDialog from "@/assets/record-dialog.webp";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Link as UILink,
} from "@repo/ui";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  PiArrowsClockwise,
  PiChatCircleText,
  PiGraduationCap,
  PiHouseLine,
  PiMicrophone,
  PiMonitor,
  PiPlayCircle,
  PiPlayFill,
  PiRecordFill,
  PiVideoCamera,
} from "react-icons/pi";
import { Link } from "wouter";

export const RecordingsEmpty = ({
  orgSlug,
  inputsEnabled,
}: {
  orgSlug: string;
  /** Cameras and audio are experimental */
  inputsEnabled: boolean;
}) => (
  <div
    className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] items-center lg:flex-1"
    data-testid="recordings-empty"
  >
    <div className="max-w-xl">
      <div className="size-14 rounded-sm bg-surface-secondary text-primary flex items-center justify-center mb-5">
        <PiPlayCircle className="size-8" />
      </div>
      <h1 className="text-3xl font-bold mb-2">Recordings</h1>
      <p className="text-xl font-semibold text-primary mb-2">
        Record and watch any of your services back
      </p>

      <UseCases />
      <Inputs enabled={inputsEnabled} />

      <div className="mt-8 flex flex-wrap gap-2">
        <Button variant="success" asChild>
          <Link
            href={`/o/${orgSlug}/settings/categories`}
            className="no-underline!"
          >
            <PiArrowsClockwise />
            Set up automatic recording
          </Link>
        </Button>
        <ManualRecording orgSlug={orgSlug} />
      </div>
    </div>

    <ExamplePreview />
  </div>
);

const ManualRecording = ({ orgSlug }: { orgSlug: string }) => (
  <Popover>
    <PopoverTrigger asChild>
      <Button variant="outline">
        <PiRecordFill />
        How to record manually
      </Button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      className="w-96 max-w-[calc(100vw-2rem)] text-sm"
    >
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Open a project from{" "}
          <UILink asChild>
            <Link href={`/o/${orgSlug}`}>Projects</Link>
          </UILink>
          .
        </li>
        <li>
          Press the ● at the bottom.
          <Screenshot
            src={recordButton}
            alt="The ● button at the bottom of a project"
            width={960}
            height={360}
          />
        </li>
        <li>
          Press <b>Record</b>. Press <b>Stop</b> when you&apos;re done.
          <Screenshot
            src={recordDialog}
            alt="The Record button in the Recording window"
            width={992}
            height={320}
          />
        </li>
      </ol>
      <p className="mt-3 text-secondary">
        The recording then shows up on this page.
      </p>
    </PopoverContent>
  </Popover>
);

const Screenshot = (props: {
  src: string;
  alt: string;
  width: number;
  height: number;
}) => (
  <img
    {...props}
    className="mt-2 h-auto w-full rounded-sm border border-stroke"
  />
);

const USE_CASES: { icon: IconType; label: string }[] = [
  { icon: PiHouseLine, label: "Catching up on a service" },
  { icon: PiChatCircleText, label: "Team feedback" },
  { icon: PiGraduationCap, label: "Training new operators" },
];

const UseCases = () => (
  <div className="mb-6">
    <p className="text-sm font-medium text-tertiary mb-2">Perfect for</p>
    <div className="flex flex-wrap gap-2">
      {USE_CASES.map(({ icon: Icon, label }) => (
        <span
          key={label}
          className="inline-flex items-center gap-1.5 rounded-sm border border-stroke bg-surface-primary px-3 py-1 text-sm"
        >
          <Icon className="size-4 text-secondary" />
          {label}
        </span>
      ))}
    </div>
  </div>
);

const INPUTS: { icon: IconType; title: string; body: string }[] = [
  {
    icon: PiMonitor,
    title: "Screens",
    body: "Always recorded. Nothing to set up.",
  },
  {
    icon: PiVideoCamera,
    title: "Cameras",
    body: "Optional. Use a phone or a computer.",
  },
  {
    icon: PiMicrophone,
    title: "Audio",
    body: "Optional. Plug a mixer into a PC with the Studio app.",
  },
];

const Inputs = ({ enabled }: { enabled: boolean }) => (
  <div className="rounded-sm border border-stroke bg-surface-secondary/60 p-3 text-sm">
    <p className="font-medium mb-3">What you can record</p>
    <div className={enabled ? "grid gap-2 sm:grid-cols-3" : "grid gap-2"}>
      {INPUTS.slice(0, enabled ? undefined : 1).map(
        ({ icon: Icon, title, body }) => (
          <div
            key={title}
            className="rounded-sm border border-stroke bg-surface-primary p-2.5"
          >
            <Icon className="size-5 text-secondary mb-1" />
            <p className="font-medium">{title}</p>
            <p className="text-xs text-tertiary">{body}</p>
          </div>
        ),
      )}
    </div>
  </div>
);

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
const ExamplePreview = () => (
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
      <div className="aspect-video rounded-sm bg-gradient-to-br from-gray-700 to-gray-900 shadow-md flex flex-col items-center justify-center text-center px-3">
        <p className="text-white text-sm sm:text-lg font-semibold leading-snug">
          Amazing grace, how sweet the sound
          <br />
          That saved a wretch like me
        </p>
      </div>
      <div className="absolute -bottom-3 -right-2 flex items-center gap-1.5 rounded-sm border border-stroke bg-surface-primary shadow-md px-2 py-1.5 text-[10px] text-secondary">
        <PiVideoCamera className="size-4" />
        Camera
      </div>
    </div>

    <div className="mt-6 rounded-sm border border-stroke bg-surface-primary overflow-hidden">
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
    </div>

    <div className="mt-3 rounded-sm border border-stroke bg-surface-primary overflow-hidden text-sm">
      {MOMENTS.map(({ at, title, current }) => (
        <div
          key={at}
          className={`flex items-baseline gap-3 border-l-4 px-3 py-2 ${
            current
              ? "border-l-blue-500 bg-blue-50 font-medium"
              : "border-l-transparent"
          }`}
        >
          <span className="w-10 shrink-0 text-xs tabular-nums text-secondary">
            {at}
          </span>
          <span className="truncate">{title}</span>
        </div>
      ))}
    </div>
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
