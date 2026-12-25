import { GiftScene } from "@/containers/Walkthrough/Recording/GiftScene";
import { RecordingWalkthrough } from "@/containers/Walkthrough/Recording/RecordingWalkthrough";
import {
  GIFT_ENDS,
  GIFT_TERMS,
} from "@/containers/Walkthrough/Recording/giftOffer";
import { useSaveOnboardingAnswers } from "@/lib/useSaveOnboardingAnswers";
import { CategoryFragment } from "@repo/graphql";
import { captureEvent } from "@repo/observability/initAnalytics";
import { Button, cn } from "@repo/ui";
import { useState } from "react";

export const RecordingPrompt = ({
  organizationSlug,
  isVenue,
  categories,
  onSaved,
}: {
  organizationSlug: string;
  isVenue: boolean;
  categories: CategoryFragment[];
  onSaved: () => void;
}) => {
  const { data, saved, save } = useSaveOnboardingAnswers();
  const [open, setOpen] = useState(false);

  const needed =
    !!data &&
    !saved.recordingPromptDismissedAt &&
    !categories.some((c) => c.captureAutoRecord);
  if (!needed && !open) return null;

  const isGift = new Date() < GIFT_ENDS;
  const noun = isVenue ? "event" : "service";

  return (
    <section
      className="overflow-hidden rounded-sm border border-stroke bg-surface-primary p-4 stack-col items-stretch gap-3"
      data-testid="recording-prompt"
    >
      <div className="-mx-4 -mt-4">
        {isGift ? (
          <GiftScene state="waiting" className="h-34" />
        ) : (
          <RecordedScreen isVenue={isVenue} />
        )}
      </div>
      <h2 className={cn("font-bold", isGift && "text-lg")}>
        {isGift ? "You have a gift!" : `Record your ${noun}s`}
      </h2>
      <p className="text-sm text-secondary">
        {isGift ? (
          <>
            Record your {noun}s, then go back and see what was on screen.{" "}
            <strong>{GIFT_TERMS}.</strong>
          </>
        ) : (
          `Go back and see what was on screen during your ${noun}. Start it yourself, or have it record automatically every time.`
        )}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="success"
          size="sm"
          onClick={() => {
            captureEvent("recording_setup_opened", { from: "dashboard" });
            setOpen(true);
          }}
        >
          Tell me more
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            captureEvent("recording_prompt_dismissed");
            save({ recordingPromptDismissedAt: new Date().toISOString() });
          }}
        >
          No thanks
        </Button>
      </div>
      <RecordingWalkthrough
        organizationSlug={organizationSlug}
        giftNoun={isGift ? noun : undefined}
        open={open}
        onOpenChange={setOpen}
        onSaved={onSaved}
      />
    </section>
  );
};

const RecordedScreen = ({ isVenue }: { isVenue: boolean }) => (
  <div
    aria-hidden
    className="relative flex h-32 items-center justify-center bg-black px-6 text-center font-bold text-white"
  >
    <span className="absolute left-3 top-3 flex items-center gap-1.5 text-xs">
      <span className="size-2 rounded-full bg-red-500 motion-safe:animate-pulse" />
      REC
    </span>
    {isVenue ? (
      "Welcome, we're glad you're here"
    ) : (
      <>
        Amazing grace, how sweet the sound
        <br />
        That saved a wretch like me
      </>
    )}
  </div>
);
