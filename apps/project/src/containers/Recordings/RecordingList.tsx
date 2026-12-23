import { formatDuration } from "@repo/lib";
import { Input, Skeleton } from "@repo/ui";
import { useMemo, useState } from "react";
import { MdChevronRight } from "react-icons/md";
import { Link } from "wouter";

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
      <p className="truncate font-medium">{s.projectName || "Untitled"}</p>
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

export const RecordingList = ({ orgSlug }: { orgSlug: string }) => {
  const { sessions, error } = useSessions(orgSlug);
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
      <p className="text-sm text-red-600">Couldn&apos;t load the recordings.</p>
    );
  }
  if (!shown) {
    return (
      <div className="stack-col items-stretch gap-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (sessions?.length === 0) {
    return (
      <p className="rounded-sm border border-dashed border-stroke p-6 text-center text-sm text-secondary">
        Nothing recorded yet. Press Record in a project, or turn on recording
        for its category.
      </p>
    );
  }
  return (
    <div className="stack-col items-stretch gap-3">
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
