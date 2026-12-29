import { formatDuration, isMobileApp } from "@repo/lib";
import { Button, Input, Skeleton } from "@repo/ui";
import { useMemo, useState } from "react";
import { MdChevronRight } from "react-icons/md";
import { PiGearSix } from "react-icons/pi";
import { Link } from "wouter";

import { PastRecordings } from "./PastRecordings";
import { RecordingsEmpty } from "./RecordingsEmpty";
import { RecordingsHelp } from "./RecordingsHelp";
import { formatDay, initials } from "./format";
import { type OrganizationSession, useSessions } from "./useSessions";

const People = ({ names }: { names: string[] }) => (
  <div className="flex -space-x-1">
    {names.slice(0, 3).map((name) => (
      <span
        key={name}
        title={name}
        className="flex size-6 items-center justify-center rounded-full border border-white bg-gray-200 text-[10px] font-medium text-gray-700"
      >
        {initials(name)}
      </span>
    ))}
    {names.length > 3 && (
      <span className="pl-2 text-xs text-secondary">+{names.length - 3}</span>
    )}
  </div>
);

const Row = ({
  session: s,
  orgSlug,
}: {
  session: OrganizationSession;
  orgSlug: string;
}) => (
  <Link
    href={`/o/${orgSlug}/recordings/${s.id}`}
    className="flex items-center gap-4 px-4 py-3 text-primary no-underline hover:bg-gray-50 hover:no-underline"
  >
    <div className="min-w-0 flex-1">
      <p className="truncate font-medium">
        {s.projectName || "Untitled"}
        {s.projectDeleted && (
          <span className="ml-1 font-normal text-secondary">
            (project deleted)
          </span>
        )}
      </p>
      <p className="text-sm text-secondary">
        {formatDay(new Date(s.startedAt).getTime())}
      </p>
    </div>
    <People names={s.authors} />
    <span className="w-20 shrink-0 text-right text-sm tabular-nums text-secondary">
      {s.inProgress ? (
        <span className="font-medium text-red-600">Recording</span>
      ) : (
        formatDuration(
          new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime(),
        )
      )}
    </span>
    <MdChevronRight className="size-5 shrink-0 text-tertiary" />
  </Link>
);

const Title = () =>
  isMobileApp() ? null : <h1 className="text-2xl font-bold">Recordings</h1>;

export const RecordingList = ({
  orgSlug,
  isAutoRecording,
  onSetUp,
  inputsEnabled,
}: {
  orgSlug: string;
  isAutoRecording: boolean;
  onSetUp: () => void;
  inputsEnabled: boolean;
}) => {
  const { data: sessions, error } = useSessions(orgSlug);
  const [search, setSearch] = useState("");

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!sessions || !term) return sessions;
    return sessions.filter(
      (s) =>
        s.projectName.toLowerCase().includes(term) ||
        s.authors.some((a) => a.toLowerCase().includes(term)),
    );
  }, [sessions, search]);

  if (error) {
    return (
      <div className="stack-col items-stretch gap-3">
        <Title />
        <p className="text-sm text-red-600">
          Couldn&apos;t load the recordings.
        </p>
      </div>
    );
  }
  if (!shown) {
    return (
      <div className="stack-col items-stretch gap-3">
        <Title />
        <div className="stack-col items-stretch gap-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </div>
    );
  }
  if (sessions?.length === 0) {
    return (
      <RecordingsEmpty
        orgSlug={orgSlug}
        isAutoRecording={isAutoRecording}
        onSetUp={onSetUp}
        inputsEnabled={inputsEnabled}
      />
    );
  }
  return (
    <div className="stack-col items-stretch gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Title />
          <RecordingsHelp orgSlug={orgSlug} />
        </div>
        <div className="flex items-center gap-1">
          <PastRecordings orgSlug={orgSlug} />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Automatic recording settings"
            title="Automatic recording settings"
            onClick={onSetUp}
          >
            <PiGearSix className="size-5" />
          </Button>
        </div>
      </div>
      <Input
        placeholder="Search projects or people"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-secondary">Nothing matches.</p>
      ) : (
        <ul className="divide-y divide-stroke rounded-sm border border-stroke">
          {shown.map((s) => (
            <li key={s.id}>
              <Row session={s} orgSlug={orgSlug} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
