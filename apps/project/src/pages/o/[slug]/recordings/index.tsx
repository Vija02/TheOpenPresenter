import { AuthRestrict, SharedLayout } from "@/components/SharedLayout";
import { SharedOrgLayout } from "@/components/SharedOrgLayout";
import { AppPage } from "@/containers/Recordings/PageShell";
import { RecordingList } from "@/containers/Recordings/RecordingList";
import { RecordingWalkthrough } from "@/containers/Walkthrough/Recording/RecordingWalkthrough";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import { useOrganizationRecordingsPageQuery } from "@repo/graphql";
import { isMobileApp } from "@repo/lib";
import { useState } from "react";
import { Redirect, useSearchParams } from "wouter";

const OrganizationRecordingsPage = () => {
  const slug = useOrganizationSlug();
  const query = useOrganizationRecordingsPageQuery({ variables: { slug } });
  const organization = query[0].data?.organizationBySlug;

  const organizationLoadingElement = useOrganizationLoading(query);

  const [params] = useSearchParams();
  // `?setup` is how the remote links here
  const [setupOpen, setSetupOpen] = useState(() => params.has("setup"));

  // Links from before each recording had its own page
  const recordingId = params.get("recording");
  if (recordingId) {
    const rest = new URLSearchParams(params);
    rest.delete("recording");
    const query = rest.toString();
    return (
      <Redirect
        replace
        href={`/o/${slug}/recordings/${encodeURIComponent(recordingId)}${query ? `?${query}` : ""}`}
      />
    );
  }

  const content = organizationLoadingElement || (
    <div className="stack-col items-stretch gap-3 lg:min-h-[calc(100dvh-10rem)]">
      <RecordingList
        orgSlug={slug}
        isAutoRecording={
          !!organization?.categories.nodes.some((c) => c.captureAutoRecord)
        }
        onSetUp={() => setSetupOpen(true)}
        inputsEnabled={!!organization?.experimentalFeaturesEnabled}
      />
      <RecordingWalkthrough
        organizationSlug={slug}
        skipIntro
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onSaved={() => query[1]({ requestPolicy: "network-only" })}
      />
    </div>
  );

  return isMobileApp() ? (
    <SharedLayout
      title="Recordings"
      query={query}
      forbidWhen={AuthRestrict.LOGGED_OUT}
      noPad
      noHeader
    >
      <AppPage>{content}</AppPage>
    </SharedLayout>
  ) : (
    <SharedOrgLayout title="Recordings" sharedOrgQuery={query}>
      {content}
    </SharedOrgLayout>
  );
};

export default OrganizationRecordingsPage;
