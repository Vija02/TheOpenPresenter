import { AuthRestrict, SharedLayout } from "@/components/SharedLayout";
import { StandardWidth } from "@/components/StandardWidth";
import { RecordingPlayer } from "@/containers/Recordings/RecordingPlayer";
import { useReviewSession } from "@/containers/Recordings/useReviewSessions";
import { useSharedQuery } from "@repo/graphql";
import { Skeleton } from "@repo/ui";
import { Link, useParams, useSearchParams } from "wouter";

const Session = ({ id }: { id: string }) => {
  const { data: session, error } = useReviewSession(id);
  const [params] = useSearchParams();
  const q = params.get("q");
  const listHref = `/admin/sessions${q ? `?${new URLSearchParams({ q })}` : ""}`;

  if (session) {
    return (
      <RecordingPlayer
        key={id}
        session={{ ...session, inProgress: false }}
        orgSlug={session.organizationSlug}
        review={{
          backHref: listHref,
          organizationName: session.organizationName,
        }}
      />
    );
  }
  return (
    <StandardWidth>
      {error || session === null ? (
        <>
          <p className="mb-2">
            {error
              ? `${error.message}.`
              : "Couldn't find that session. Its times may have been worked out again since."}
          </p>
          <Link href={listHref}>See all sessions</Link>
        </>
      ) : (
        <Skeleton className="h-40" />
      )}
    </StandardWidth>
  );
};

const AdminSessionPage = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const query = useSharedQuery();
  return (
    <SharedLayout
      title="Session"
      query={query}
      forbidWhen={AuthRestrict.LOGGED_OUT | AuthRestrict.NOT_ADMIN}
      noPad
    >
      <Session id={sessionId} />
    </SharedLayout>
  );
};

export default AdminSessionPage;
