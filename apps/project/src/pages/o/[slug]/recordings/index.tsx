import { SharedOrgLayout } from "@/components/SharedOrgLayout";
import { RecordingList } from "@/containers/Recordings/RecordingList";
import {
  useOrganizationLoading,
  useOrganizationSlug,
} from "@/lib/permissionHooks/organization";
import { useOrganizationRecordingsPageQuery } from "@repo/graphql";
import { appData } from "@repo/lib";
import { Alert } from "@repo/ui";
import { Link, Redirect, useSearchParams } from "wouter";

const OrganizationRecordingsPage = () => {
  const slug = useOrganizationSlug();
  const query = useOrganizationRecordingsPageQuery({ variables: { slug } });
  const organization = query[0].data?.organizationBySlug;

  const organizationLoadingElement = useOrganizationLoading(query);

  const billing = organization?.billingInfo;
  const isSubscriber =
    billing?.subscriptionStatus === "active" ||
    billing?.subscriptionStatus === "trialing" ||
    (billing?.lifetimeRoomCount ?? 0) > 0 ||
    !!billing?.isSponsored;
  const [params] = useSearchParams();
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

  const showPlanNotice = !!appData.getStripePublishableKey() && !isSubscriber;

  return (
    <SharedOrgLayout title="Recordings" sharedOrgQuery={query}>
      {organizationLoadingElement ||
        (organization?.experimentalFeaturesEnabled ? (
          <div className="stack-col items-stretch gap-3">
            {showPlanNotice && (
              <Alert
                title="Recordings is a Cloud plan feature"
                subtitle="You can use it for free while it's new. Later, you'll need to subscribe."
                action={
                  <Link
                    href={`/o/${slug}/billing`}
                    className="text-sm font-medium text-inherit! underline underline-offset-2"
                  >
                    See plans
                  </Link>
                }
              />
            )}
            <h1 className="text-2xl font-bold">Recordings</h1>
            <RecordingList orgSlug={slug} />
          </div>
        ) : (
          <p className="text-secondary">
            Recordings are an experimental feature. Turn on experimental
            features in this organization's settings to use them.
          </p>
        ))}
    </SharedOrgLayout>
  );
};

export default OrganizationRecordingsPage;
