import {
  Badge,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/ui";
import type { IconType } from "react-icons";
import {
  PiArrowsClockwise,
  PiChatCircleText,
  PiGraduationCap,
  PiHouseLine,
  PiMicrophone,
  PiMonitor,
  PiPlayCircle,
  PiRecordFill,
  PiVideoCamera,
} from "react-icons/pi";
import { Link } from "wouter";

import { ExampleRecording } from "./ExampleRecording";
import { ManualRecordingSteps } from "./ManualRecordingSteps";
import { PastRecordings } from "./PastRecordings";

export const RecordingsEmpty = ({
  orgSlug,
  isAutoRecording,
  onSetUp,
  inputsEnabled,
}: {
  orgSlug: string;
  isAutoRecording: boolean;
  onSetUp: () => void;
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
      <p className="text-xl font-semibold text-primary mb-4">
        Record and watch any of your services back
      </p>

      <PastRecordings orgSlug={orgSlug} asBanner />
      <UseCases />
      <Inputs orgSlug={orgSlug} enabled={inputsEnabled} />

      <div className="mt-8 flex flex-wrap gap-2">
        <Button
          variant={isAutoRecording ? "outline" : "success"}
          onClick={onSetUp}
        >
          <PiArrowsClockwise />
          {isAutoRecording
            ? "Change automatic recording"
            : "Set up automatic recording"}
        </Button>
        <ManualRecording orgSlug={orgSlug} />
      </div>
    </div>

    <ExampleRecording />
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
      <ManualRecordingSteps orgSlug={orgSlug} />
      <p className="mt-3 text-secondary">
        The recording then shows up on this page.
      </p>
    </PopoverContent>
  </Popover>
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

const INPUTS: {
  icon: IconType;
  title: string;
  body: string;
  isExperimental?: boolean;
}[] = [
  {
    icon: PiMonitor,
    title: "Screens",
    body: "Always recorded. Nothing to set up.",
  },
  {
    icon: PiVideoCamera,
    title: "Cameras",
    body: "Optional. Use a phone or a computer.",
    isExperimental: true,
  },
  {
    icon: PiMicrophone,
    title: "Audio",
    body: "Optional. Plug a mixer into a PC with the Studio app.",
    isExperimental: true,
  },
];

const Inputs = ({
  orgSlug,
  enabled,
}: {
  orgSlug: string;
  enabled: boolean;
}) => (
  <div className="rounded-sm border border-stroke bg-surface-secondary/60 p-3 text-sm">
    <p className="font-medium mb-3">What you can record</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {INPUTS.map(({ icon: Icon, title, body, isExperimental }) => (
        <div
          key={title}
          className="rounded-sm border border-stroke bg-surface-primary p-2.5"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <Icon className="size-5 text-secondary" />
            {isExperimental && <Badge size="sm">Experimental</Badge>}
          </div>
          <p className="font-medium">{title}</p>
          <p className="text-xs text-tertiary">{body}</p>
        </div>
      ))}
    </div>
    {!enabled && (
      <p className="mt-3 text-xs text-secondary">
        To record cameras and audio, turn on experimental features in{" "}
        <Link href={`/o/${orgSlug}/settings/general`} className="underline">
          Settings
        </Link>
        .
      </p>
    )}
  </div>
);
