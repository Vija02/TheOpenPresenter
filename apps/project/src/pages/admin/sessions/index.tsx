import { AuthRestrict, SharedLayout } from "@/components/SharedLayout";
import { formatDay } from "@/containers/Recordings/format";
import {
  type ReviewSession,
  useReviewSessions,
} from "@/containers/Recordings/useReviewSessions";
import { useSharedQuery } from "@repo/graphql";
import { formatDuration } from "@repo/lib";
import { Input, Skeleton } from "@repo/ui";
import { useMemo } from "react";
import { MdChevronRight } from "react-icons/md";
import { Link, useSearchParams } from "wouter";

const STATUS: Record<ReviewSession["status"], string | null> = {
  added: "Added",
  recorded: "Already recorded",
  dismissed: "Dismissed",
  suggested: null,
};

const Row = ({
  session: s,
  search,
}: {
  session: ReviewSession;
  search: string;
}) => {
  const start = new Date(s.startedAt).getTime();
  return (
    <Link
      href={`/admin/sessions/${s.id}${search ? `?${new URLSearchParams({ q: search })}` : ""}`}
      className="flex items-center gap-4 px-4 py-3 text-primary no-underline hover:bg-gray-50 hover:no-underline"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{s.organizationName}</p>
        <p className="truncate text-sm text-secondary">
          {s.projectName || "Untitled"}
        </p>
      </div>
      {STATUS[s.status] && (
        <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-secondary">
          {STATUS[s.status]}
        </span>
      )}
      <div className="shrink-0 text-right text-sm tabular-nums text-secondary">
        <p>{formatDay(start)}</p>
        <p>{formatDuration(new Date(s.endedAt).getTime() - start)}</p>
      </div>
      <MdChevronRight className="size-5 shrink-0 text-tertiary" />
    </Link>
  );
};

const Sessions = () => {
  const { data: sessions, error } = useReviewSessions();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sessions?.filter((s) =>
      `${s.organizationName} ${s.projectName}`.toLowerCase().includes(term),
    );
  }, [sessions, search]);

  if (!sessions && error) {
    return <p className="text-sm text-red-600">{error.message}.</p>;
  }
  if (!shown) return <Skeleton className="h-40" />;
  return (
    <>
      <Input
        placeholder="Search churches or projects"
        value={search}
        onChange={(e) => {
          const q = e.target.value;
          setParams(q ? { q } : {}, { replace: true });
        }}
      />
      {shown.length === 0 ? (
        <p className="text-sm text-secondary">
          {search ? "Nothing matches." : "No sessions found yet."}
        </p>
      ) : (
        <ul className="divide-y divide-stroke rounded-sm border border-stroke">
          {shown.map((s) => (
            <li key={s.id}>
              <Row session={s} search={search} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

const AdminSessionsPage = () => {
  const query = useSharedQuery();
  return (
    <SharedLayout
      title="Sessions"
      query={query}
      forbidWhen={AuthRestrict.LOGGED_OUT | AuthRestrict.NOT_ADMIN}
      navbarRight={
        <Link href="/o" className="text-sm text-white">
          Back to dashboard
        </Link>
      }
    >
      <div className="stack-col items-stretch gap-3">
        <div>
          <h1 className="text-2xl font-bold">Sessions</h1>
          <p className="text-sm text-secondary">
            When we think each church presented, newest first.
          </p>
        </div>
        <Sessions />
      </div>
    </SharedLayout>
  );
};

export default AdminSessionsPage;
