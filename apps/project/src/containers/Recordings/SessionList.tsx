import { formatDuration } from "@repo/lib";
import { Input, Skeleton } from "@repo/ui";
import { formatDistanceToNow } from "date-fns";
import { useMemo, useState } from "react";

import { initials } from "./format";

export type OrganizationSession = {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  startedAt: string;
  /** Now, while it's still recording */
  endedAt: string;
  inProgress: boolean;
  changes: number;
  authors: string[];
};

export const sessionKey = (s: OrganizationSession) => s.id;

const People = ({ names }: { names: string[] }) => (
  <div className="flex -space-x-1">
    {names.slice(0, 3).map((name) => (
      <span
        key={name}
        title={name}
        className="flex size-5 items-center justify-center rounded-full border border-white bg-gray-200 text-[10px] font-medium text-gray-700"
      >
        {initials(name)}
      </span>
    ))}
    {names.length > 3 && (
      <span className="pl-2 text-xs text-secondary">+{names.length - 3}</span>
    )}
  </div>
);

export const SessionList = ({
  sessions,
  error,
  selected,
  onSelect,
}: {
  sessions: OrganizationSession[] | null;
  error: boolean;
  selected: string | null;
  onSelect: (session: OrganizationSession) => void;
}) => {
  const [search, setSearch] = useState("");
  // Small screens show just the picked one, so the player isn't pushed down
  const [expanded, setExpanded] = useState(false);
  const collapsed = !expanded && !!selected;

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!sessions || !term) return sessions;
    return sessions.filter(
      (s) =>
        s.projectName.toLowerCase().includes(term) ||
        s.authors.some((a) => a.toLowerCase().includes(term)),
    );
  }, [sessions, search]);

  return (
    <div className="flex max-h-[60vh] min-h-0 flex-col rounded-sm border border-stroke lg:max-h-none">
      <div
        className={`border-b border-stroke p-2 ${collapsed ? "hidden lg:block" : ""}`}
      >
        <Input
          placeholder="Search projects or people"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error && (
          <p className="p-3 text-sm text-red-600">
            Couldn't load the recordings.
          </p>
        )}
        {!error && !shown && (
          <div className="stack-col items-stretch gap-2 p-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        )}
        {shown?.length === 0 && (
          <p className="p-3 text-sm text-secondary">
            {sessions?.length
              ? "Nothing matches."
              : "Nothing recorded yet. Press Record in a project and it shows up here."}
          </p>
        )}
        {shown?.map((s) => {
          const key = sessionKey(s);
          const start = new Date(s.startedAt).getTime();
          const end = new Date(s.endedAt).getTime();
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                onSelect(s);
                setExpanded(false);
              }}
              className={`w-full cursor-pointer border-b border-l-4 border-b-stroke px-3 py-2 text-left hover:bg-gray-50 ${
                selected === key
                  ? "block border-l-blue-500 bg-blue-50/50"
                  : `border-l-transparent ${collapsed ? "hidden lg:block" : "block"}`
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">
                  {s.projectName || "Untitled"}
                </span>
                <span className="shrink-0 text-xs text-secondary">
                  {s.inProgress
                    ? "Recording"
                    : formatDistanceToNow(start, { addSuffix: true })}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-secondary">
                <span>
                  {formatDuration(end - start)} · {s.changes} changes
                </span>
                <People names={s.authors} />
              </div>
            </button>
          );
        })}
      </div>
      {selected && sessions && sessions.length > 1 && (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          className="cursor-pointer border-t border-stroke px-3 py-2 text-left text-sm text-blue-600 lg:hidden"
        >
          {expanded
            ? "Hide other recordings"
            : `Show all ${sessions.length} recordings`}
        </button>
      )}
    </div>
  );
};
