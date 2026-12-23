import { AuthRestrict, SharedLayout } from "@/components/SharedLayout";
import { StandardWidth } from "@/components/StandardWidth";
import { RecordingPlayer } from "@/containers/Recordings/RecordingPlayer";
import { useSessions } from "@/containers/Recordings/useSessions";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import { useOrganizationRecordingsPageQuery } from "@repo/graphql";
import { Link, useParams } from "wouter";

const Recording = ({ slug, id }: { slug: string; id: string }) => {
  const { sessions, error } = useSessions(slug);
  const session = sessions?.find((s) => s.id === id);
  if (session) {
    return <RecordingPlayer key={id} session={session} orgSlug={slug} />;
  }
  if (!sessions && !error) return null;
  return (
    <StandardWidth>
      <p className="mb-2">
        {error
          ? "Couldn't load the recording."
          : "Couldn't find that recording. It may have been deleted."}
      </p>
      <Link href={`/o/${slug}/recordings`}>See all recordings</Link>
    </StandardWidth>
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
    >
      {organizationLoadingElement ? (
        <StandardWidth>{organizationLoadingElement}</StandardWidth>
      ) : organization?.experimentalFeaturesEnabled ? (
        <Recording slug={slug} id={recordingId} />
      ) : (
        <StandardWidth>
          <p className="text-secondary">
            Recordings are an experimental feature. Turn on experimental
            features in this organization&apos;s settings to use them.
          </p>
        </StandardWidth>
      )}
    </SharedLayout>
  );
};

export default OrganizationRecordingPage;
