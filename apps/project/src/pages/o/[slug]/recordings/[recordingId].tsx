import { AuthRestrict, SharedLayout } from "@/components/SharedLayout";
import { StandardWidth } from "@/components/StandardWidth";
import { AppPage, RecordingLoading } from "@/containers/Recordings/PageShell";
import { RecordingPlayer } from "@/containers/Recordings/RecordingPlayer";
import { useSessions } from "@/containers/Recordings/useSessions";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import { useOrganizationRecordingsPageQuery } from "@repo/graphql";
import { isMobileApp } from "@repo/lib";
import type { ReactNode } from "react";
import { Link, useParams } from "wouter";

const Message = ({ slug, children }: { slug: string; children: ReactNode }) =>
  isMobileApp() ? (
    <AppPage back={`/o/${slug}/recordings`}>{children}</AppPage>
  ) : (
    <StandardWidth>{children}</StandardWidth>
  );

const Recording = ({ slug, id }: { slug: string; id: string }) => {
  const { data: sessions, error, isFetching } = useSessions(slug);
  // The list's copy can be out of date, eg. while it's still recording
  if (isFetching) return <RecordingLoading />;
  const session = sessions?.find((s) => s.id === id);
  if (session) {
    return <RecordingPlayer key={id} session={session} orgSlug={slug} />;
  }
  return (
    <Message slug={slug}>
      <p className="mb-2">
        {error
          ? "Couldn't load the recording."
          : "Couldn't find that recording. It may have been deleted."}
      </p>
      <Link href={`/o/${slug}/recordings`}>See all recordings</Link>
    </Message>
  );
};

const OrganizationRecordingPage = () => {
  const slug = useOrganizationSlug();
  const { recordingId } = useParams<{ recordingId: string }>();
  const query = useOrganizationRecordingsPageQuery({ variables: { slug } });
  const organizationLoadingElement = useOrganizationLoading(query);

  return (
    <SharedLayout
      title="Recording"
      query={query}
      forbidWhen={AuthRestrict.LOGGED_OUT}
      noPad
      noHeader={isMobileApp()}
    >
      {query[0].fetching && !query[0].data ? (
        <RecordingLoading />
      ) : organizationLoadingElement ? (
        <Message slug={slug}>{organizationLoadingElement}</Message>
      ) : (
        <Recording slug={slug} id={recordingId} />
      )}
    </SharedLayout>
  );
};

export default OrganizationRecordingPage;
