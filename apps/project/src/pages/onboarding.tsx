import { AboutStep } from "@/containers/Onboarding/AboutStep";
import {
  ChurchStep,
  ChurchStepResult,
} from "@/containers/Onboarding/ChurchStep";
import { InviteStep } from "@/containers/Onboarding/InviteStep";
import { OnboardingShell } from "@/containers/Onboarding/OnboardingShell";
import { VerifyStep } from "@/containers/Onboarding/VerifyStep";
import { getFindStepCopy, organizationKindInfo } from "@/lib/organizationType";
import {
  OnboardingPageDocument,
  OrganizationType,
  useOnboardingPageQuery,
  useResendEmailVerificationMutation,
  useUpdateOnboardingDataMutation,
} from "@repo/graphql";
import {
  OnboardingData,
  detectLocaleInfo,
  parseOnboardingData,
} from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import { Button, Skeleton } from "@repo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useClient } from "urql";
import { useLocation } from "wouter";

type StepName = "about" | "church" | "invite";

const stepOrder = ["verify", "about", "church", "invite"] as const;

const Onboarding = () => {
  const [, navigate] = useLocation();

  const query = useOnboardingPageQuery();
  const [{ data, fetching }, refetchOnboardingPage] = query;
  const currentUser = data?.currentUser;

  const client = useClient();

  const recheckVerification = useCallback(() => {
    refetchOnboardingPage({ requestPolicy: "network-only" });
  }, [refetchOnboardingPage]);

  const checkVerified = useCallback(async () => {
    const result = await client
      .query(OnboardingPageDocument, {}, { requestPolicy: "network-only" })
      .toPromise();
    return result.data?.currentUser?.isVerified === true;
  }, [client]);

  const [, updateOnboardingData] = useUpdateOnboardingDataMutation();
  const [, resendEmailVerification] = useResendEmailVerificationMutation();

  const [answers, setAnswers] = useState<OnboardingData>({});
  const [step, setStep] = useState<StepName>("about");
  const [organization, setOrganization] = useState<ChurchStepResult | null>(
    null,
  );
  // Marking the flow complete refetches the user
  const [finishing, setFinishing] = useState(false);
  const hasResumed = useRef(false);
  // `/onboarding?restart` runs the whole flow again, even with an org (for testing)
  const [restart] = useState(() =>
    new URLSearchParams(window.location.search).has("restart"),
  );
  const mergedForUser = useRef<string | null>(null);

  // Pick up whatever the server already knows
  useEffect(() => {
    if (!currentUser || mergedForUser.current === currentUser.id) return;
    mergedForUser.current = currentUser.id;
    setAnswers((local) => ({
      ...detectLocaleInfo(),
      // A restart starts clean, so ids from the last org aren't reused
      ...(restart ? {} : parseOnboardingData(currentUser.onboardingData)),
      ...local,
    }));
  }, [currentUser, restart]);

  const persist = useCallback(
    async (next: OnboardingData) => {
      setAnswers(next);
      if (currentUser?.id) {
        try {
          await updateOnboardingData({
            id: currentUser.id,
            onboardingData: next,
          });
        } catch {}
      }
    },
    [currentUser?.id, updateOnboardingData],
  );

  const existingMembership = currentUser?.organizationMemberships.nodes[0];
  const existingOrganization = existingMembership?.organization;

  // A user who lands here mid-flow (social login, refresh, a bookmark) resumes
  // rather than restarts.
  useEffect(() => {
    if (fetching) return;
    if (!currentUser) {
      navigate("/register", { replace: true });
      return;
    }
    if (answers.completedAt && existingOrganization && !finishing && !restart) {
      navigate(`/o/${existingOrganization.slug}`, { replace: true });
      return;
    }
    if (!hasResumed.current) {
      hasResumed.current = true;
      if (restart) return;
      // Read what's saved directly; `answers` may not have it merged in yet
      const saved = parseOnboardingData(currentUser.onboardingData);
      if (existingOrganization) {
        setStep("invite");
      } else if (saved.organizationKind) {
        setStep("church");
      }
    }
  }, [
    fetching,
    currentUser,
    existingOrganization,
    answers.completedAt,
    finishing,
    restart,
    navigate,
  ]);

  const organizationType = answers.organizationType ?? OrganizationType.Church;

  const stepIndex = stepOrder.indexOf(step) + 1;

  const targetOrganizationSlug =
    organization?.organizationSlug ?? existingOrganization?.slug;
  const targetOrganizationId =
    organization?.organizationId ?? existingOrganization?.id;

  const primaryEmailId = currentUser?.userEmails.nodes[0]?.id;

  const handleResendVerification = useCallback(async () => {
    if (!primaryEmailId) return;
    try {
      await resendEmailVerification({ emailId: primaryEmailId });
      toast.success("Verification email has been sent!");
    } catch {
      toast.error("Could not send the verification email, please try again.");
    }
  }, [primaryEmailId, resendEmailVerification]);

  /** Both church-step exits that hand back a personal org end the flow here. */
  const finishWithPersonalOrg = useCallback(
    (result: ChurchStepResult) => {
      setFinishing(true);
      persist({
        ...answers,
        skippedOrganization: true,
        completedAt: new Date().toISOString(),
      });
      navigate(`/o/${result.organizationSlug}`);
    },
    [answers, persist, navigate],
  );

  const handleFinish = useCallback(async () => {
    setFinishing(true);
    await persist({ ...answers, completedAt: new Date().toISOString() });
    captureEvent("onboarding_completed", {
      organization_type: organizationType,
      organization_kind: answers.organizationKind,
      skipped_organization: answers.skippedOrganization === true,
    });

    if (!targetOrganizationSlug) {
      navigate("/org/overview");
      return;
    }

    navigate(`/o/${targetOrganizationSlug}`);
  }, [answers, organizationType, persist, navigate, targetOrganizationSlug]);

  if (fetching && !data) {
    return <Skeleton className="h-40" />;
  }

  // Joining an organization requires a verified address.
  if (currentUser && !currentUser.isVerified) {
    return (
      <OnboardingShell
        title="Verify your email"
        step={stepOrder.indexOf("verify") + 1}
        totalSteps={stepOrder.length}
        heading="Verify your email"
        subheading="Just to check we can reach you. It takes a few seconds."
      >
        <VerifyStep
          email={currentUser.userEmails.nodes[0]?.email}
          onResend={handleResendVerification}
          onRecheck={recheckVerification}
          onCheckVerified={checkVerified}
        />
      </OnboardingShell>
    );
  }

  if (step === "about") {
    return (
      <AboutStep
        step={stepIndex}
        totalSteps={stepOrder.length}
        initialKind={answers.organizationKind}
        initialOther={answers.organizationKindOther}
        onDone={({ kind, other }) => {
          const type = organizationKindInfo[kind].organizationType;
          persist({
            ...answers,
            organizationKind: kind,
            organizationKindOther: other,
            organizationType: type,
          });
          captureEvent("onboarding_kind_selected", {
            organization_type: type,
            organization_kind: kind,
          });
          setStep("church");
        }}
      />
    );
  }

  if (step === "church") {
    const copy = getFindStepCopy(answers.organizationKind);
    return (
      <OnboardingShell
        title="Find your group"
        step={stepIndex}
        totalSteps={stepOrder.length}
        heading={copy.heading}
        subheading={copy.subheading}
      >
        <ChurchStep
          organizationType={organizationType}
          organizationKind={answers.organizationKind}
          onChangeKind={() => setStep("about")}
          userName={currentUser?.name}
          existingOrganization={
            targetOrganizationId && targetOrganizationSlug
              ? {
                  organizationId: targetOrganizationId,
                  organizationSlug: targetOrganizationSlug,
                }
              : null
          }
          onDemoCreated={(result) => {
            finishWithPersonalOrg(result);
            captureEvent("onboarding_demo_created");
          }}
          onSkipped={(result) => {
            finishWithPersonalOrg(result);
            captureEvent("onboarding_completed", {
              organization_type: organizationType,
              organization_kind: answers.organizationKind,
              skipped_organization: true,
            });
          }}
          onDone={(result) => {
            persist({
              ...answers,
              skippedOrganization: false,
            });
            setOrganization(result);
            setStep("invite");
          }}
        />
      </OnboardingShell>
    );
  }

  if (step === "invite") {
    if (!targetOrganizationId) {
      return null;
    }

    return (
      <OnboardingShell
        title="Invite your team"
        step={stepIndex}
        totalSteps={stepOrder.length}
        heading="Invite your team"
        subheading="Invite the rest of your team so they can run the screen too. You can always do this later."
        footer={
          <div className="flex justify-between items-center">
            <Button
              variant="link"
              size="sm"
              onClick={() => setStep("church")}
              data-testid="onboarding-invite-back"
            >
              Back
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="link"
                size="sm"
                className="text-tertiary"
                onClick={handleFinish}
                data-testid="onboarding-invite-skip"
              >
                Skip
              </Button>
              <Button
                variant="success"
                onClick={handleFinish}
                data-testid="onboarding-invite-continue"
              >
                Continue
              </Button>
            </div>
          </div>
        }
      >
        <InviteStep organizationId={targetOrganizationId} />
      </OnboardingShell>
    );
  }

  return null;
};

export default Onboarding;
