import { dayPartName, isUntouchedDefault } from "@/lib/categorySchedule";
import { useSaveOnboardingAnswers } from "@/lib/useSaveOnboardingAnswers";
import {
  OrganizationType,
  RecordingSetupQuery,
  useCreateCategoryMutation,
  useRecordingSetupQuery,
  useUpdateCategoryMutation,
  useUpdateOrganizationMutation,
} from "@repo/graphql";
import { browserTimeZone, extractError, formatCadence } from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import {
  Alert,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Skeleton,
  TimeZonePicker,
} from "@repo/ui";
import { useState } from "react";
import { toast } from "react-toastify";

import { CreateStep } from "./CreateStep";
import { DoneStep } from "./DoneStep";
import { GiftStep } from "./GiftStep";
import { ManualStep } from "./ManualStep";
import { type Meeting, WhenStep } from "./WhenStep";

type Organization = NonNullable<RecordingSetupQuery["organizationBySlug"]>;

type RecordingWalkthroughProps = {
  organizationSlug: string;
  /** Start at automatic recording, for people who know how to press Record */
  skipIntro?: boolean;
  /** Opens as a gift first. What they record: "service" or "event" */
  giftNoun?: string;
  onClose: () => void;
  onSaved: () => void;
};

export const RecordingWalkthrough = ({
  open,
  onOpenChange,
  ...props
}: Omit<RecordingWalkthroughProps, "onClose"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent size="2xl" data-testid="recording-setup">
      {open && (
        <LoadedWalkthrough {...props} onClose={() => onOpenChange(false)} />
      )}
    </DialogContent>
  </Dialog>
);

const LoadedWalkthrough = (props: RecordingWalkthroughProps) => {
  const [giftSeen, setGiftSeen] = useState(false);
  const [{ data, error, fetching, stale }] = useRecordingSetupQuery({
    variables: { slug: props.organizationSlug },
    requestPolicy: "cache-and-network",
  });
  // Kept once loaded, so saving can't change the steps underneath them
  const [organization, setOrganization] = useState<Organization | null>(null);
  if (!organization && !fetching && !stale && data?.organizationBySlug) {
    setOrganization(data.organizationBySlug);
  }

  if (props.giftNoun && !giftSeen) {
    return (
      <GiftStep
        noun={props.giftNoun}
        onClose={props.onClose}
        onNext={() => setGiftSeen(true)}
      />
    );
  }
  if (organization) return <Steps {...props} organization={organization} />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Recording</DialogTitle>
      </DialogHeader>
      <DialogBody className="pb-6">
        {error ? (
          <Alert variant="destructive" title="Couldn't load your settings" />
        ) : (
          <Skeleton className="h-32" />
        )}
      </DialogBody>
    </>
  );
};

type Step = "manual" | "when" | "create" | "done";

const Steps = ({
  organization,
  organizationSlug,
  skipIntro = false,
  onClose,
  onSaved,
}: RecordingWalkthroughProps & { organization: Organization }) => {
  const type = organization.organizationType ?? OrganizationType.Church;
  const noun = type === OrganizationType.Venue ? "event" : "service";
  const categories = organization.categories.nodes;
  const needsTime = categories.every((c) => isUntouchedDefault(c, type));
  const wasOn = categories.some((c) => c.captureAutoRecord);

  const [step, setStep] = useState<Step>(
    wasOn || skipIntro ? "when" : "manual",
  );
  const [picked, setPicked] = useState<string[]>(() =>
    categories.filter((c) => !wasOn || c.captureAutoRecord).map((c) => c.id),
  );
  const [meeting, setMeeting] = useState<Meeting>({
    day: 0,
    time: "10:00",
    duration: 90,
  });
  const [autoCreate, setAutoCreate] = useState(true);
  // UTC is what organizations get when we didn't know theirs
  const [timeZone, setTimeZone] = useState(
    organization.currentUserIsOwner && organization.timeZone === "UTC"
      ? (browserTimeZone() ?? organization.timeZone)
      : organization.timeZone,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const { save: saveAnswers } = useSaveOnboardingAnswers();
  const [, createCategory] = useCreateCategoryMutation();
  const [, updateCategory] = useUpdateCategoryMutation();
  const [, updateOrganization] = useUpdateOrganizationMutation();

  const recorded = categories.filter((c) => picked.includes(c.id));
  // Only ones that repeat can be made ahead of time
  const creatable = recorded.filter(
    (c) => !!c.recurrence && !c.autoCreateProjects,
  );
  const asksToCreate = !wasOn && (needsTime || creatable.length > 0);
  const whenStep = skipIntro ? 1 : 2;
  const totalSteps = asksToCreate ? whenStep + 1 : whenStep;
  const madeForThem = needsTime
    ? autoCreate
    : recorded.some(
        (c) => c.autoCreateProjects || (autoCreate && creatable.includes(c)),
      );
  const names = needsTime
    ? [dayPartName(meeting.day, meeting.time)]
    : recorded.map((c) => c.name);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      // First, so nothing records at the wrong time
      if (timeZone !== organization.timeZone) {
        await updateOrganization({
          input: { id: organization.id, patch: { timeZone } },
        });
      }
      if (needsTime) {
        const fields = {
          name: dayPartName(meeting.day, meeting.time),
          recurrence: formatCadence({
            kind: "weekly",
            interval: 1,
            weekdays: [meeting.day],
          }),
          startTime: meeting.time,
          durationMinutes: meeting.duration,
          isDefault: true,
          autoCreateProjects: autoCreate,
          captureAutoRecord: true,
        };
        const untouched = categories[0];
        if (untouched) {
          await updateCategory({ id: untouched.id, patch: fields });
        } else {
          await createCategory({
            category: { organizationId: organization.id, ...fields },
          });
        }
      } else {
        for (const category of categories) {
          const captureAutoRecord = picked.includes(category.id);
          const create =
            asksToCreate && autoCreate && creatable.includes(category);
          if (captureAutoRecord === category.captureAutoRecord && !create) {
            continue;
          }
          await updateCategory({
            id: category.id,
            patch: {
              captureAutoRecord,
              ...(create ? { autoCreateProjects: true } : {}),
            },
          });
        }
      }
      captureEvent("recording_setup_saved", {
        new_schedule: needsTime,
        recording: names.length,
        auto_create: asksToCreate ? autoCreate : null,
      });
      onSaved();
      if (wasOn) {
        toast.success(
          picked.length > 0
            ? "Automatic recording updated"
            : "Automatic recording is off",
        );
        onClose();
      } else {
        setStep("done");
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const errorAlert = error ? (
    <Alert variant="destructive" title="That didn't work">
      {extractError(error as Error).message}
    </Alert>
  ) : null;

  if (step === "manual") {
    return (
      <ManualStep
        noun={noun}
        totalSteps={totalSteps}
        onJustManual={() => {
          captureEvent("recording_setup_manual_only");
          void saveAnswers({
            recordingPromptDismissedAt: new Date().toISOString(),
          });
          onClose();
        }}
        onNext={() => setStep("when")}
      />
    );
  }

  if (step === "when") {
    const isFirst = skipIntro || wasOn;
    return (
      <WhenStep
        noun={noun}
        step={wasOn || totalSteps === 1 ? undefined : whenStep}
        totalSteps={totalSteps}
        organizationSlug={organizationSlug}
        meeting={needsTime ? meeting : null}
        onMeetingChange={setMeeting}
        categories={categories}
        picked={picked}
        onPickedChange={setPicked}
        timeZonePicker={
          organization.currentUserIsOwner && (
            <TimeZonePicker value={timeZone} onChange={setTimeZone} />
          )
        }
        error={errorAlert}
        backLabel={isFirst ? "Cancel" : "Back"}
        onBack={isFirst ? onClose : () => setStep("manual")}
        nextLabel={wasOn ? "Save" : asksToCreate ? "Next" : "Turn on"}
        onNext={asksToCreate ? () => setStep("create") : save}
        canContinue={needsTime ? !!meeting.time : wasOn || picked.length > 0}
        isLoading={busy}
      />
    );
  }

  if (step === "create") {
    return (
      <CreateStep
        noun={noun}
        step={totalSteps}
        value={autoCreate}
        onChange={setAutoCreate}
        error={errorAlert}
        onBack={() => setStep("when")}
        onNext={save}
        isLoading={busy}
      />
    );
  }

  return (
    <DoneStep
      noun={noun}
      names={names}
      madeForThem={madeForThem}
      onClose={onClose}
    />
  );
};
