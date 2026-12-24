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
  const { sessions, error } = useSessions(slug);
  const session = sessions?.find((s) => s.id === id);
  if (session) {
    return <RecordingPlayer key={id} session={session} orgSlug={slug} />;
  }
  if (!sessions && !error) return <RecordingLoading />;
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
  const organization = query[0].data?.organizationBySlug;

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
      ) : organization?.experimentalFeaturesEnabled ? (
        <Recording slug={slug} id={recordingId} />
      ) : (
        <Message slug={slug}>
          <p className="text-secondary">
            Recordings are an experimental feature. Turn on experimental
            features in this organization&apos;s settings to use them.
          </p>
        </Message>
      )}
    </SharedLayout>
  );
};

export default OrganizationRecordingPage;
