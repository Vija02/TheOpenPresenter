import { FounderSignature } from "@/assets/FounderSignature";
import founderPhoto from "@/assets/founder.jpg";
import { useSaveOnboardingAnswers } from "@/lib/useSaveOnboardingAnswers";
import { OrganizationType } from "@repo/graphql";
import { captureEvent } from "@repo/observability/initAnalytics";
import { Button, Dialog, DialogContent, DialogTitle } from "@repo/ui";
import { useState } from "react";

import { OpenFounderWelcomeContext } from "./founderWelcomeContext";

const switching = (first: string) =>
  `I know that switching tools can be intimidating. We hope that your first ${first} with it will go smoothly. If anything gets in your way, let me know and I'll be more than happy to help.`;

const FOUNDER_NOTE = {
  body: {
    faith: [
      "Thanks for giving TheOpenPresenter a try. We hope that this software will help you in your ministry.",
      switching("Sunday"),
    ],
    venue: [
      "Thanks for giving TheOpenPresenter a try. We hope that this software will help you run great events.",
      switching("event"),
    ],
  },
  signature: "Michael",
  name: "Michael Salim",
  role: "Founder, TheOpenPresenter",
};

export const FounderWelcome = ({
  organizationType,
  children,
}: {
  organizationType?: OrganizationType | null;
  children?: React.ReactNode;
}) => {
  const { data, saved, save } = useSaveOnboardingAnswers();
  const [open, setOpen] = useState<boolean | null>(null);

  // Not for accounts from before onboarding
  const show =
    !!data && (open ?? (!!saved.completedAt && !saved.welcomeSeenAt));

  const close = () => {
    setOpen(false);
    if (!saved.welcomeSeenAt) {
      save({ welcomeSeenAt: new Date().toISOString() });
      captureEvent("setup_welcome_closed");
    }
  };

  return (
    <OpenFounderWelcomeContext.Provider value={() => setOpen(true)}>
      {children}
      <WelcomeModal
        open={show}
        onClose={close}
        isVenue={organizationType === OrganizationType.Venue}
      />
    </OpenFounderWelcomeContext.Provider>
  );
};

const WelcomeModal = ({
  open,
  onClose,
  isVenue,
}: {
  open: boolean;
  onClose: () => void;
  isVenue: boolean;
}) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    <DialogContent size="md" data-testid="setup-welcome">
      <div className="my-auto stack-col items-stretch gap-4 px-6 pt-8 pb-6">
        <DialogTitle className="text-xl font-bold">
          Welcome to TheOpenPresenter
        </DialogTitle>
        <div className="stack-col items-stretch gap-3">
          {FOUNDER_NOTE.body[isVenue ? "venue" : "faith"].map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
        <div className="stack-col items-start gap-2">
          <FounderSignature
            aria-label={FOUNDER_NOTE.signature}
            className="h-10 w-auto -ml-1"
          />
          <div className="flex items-center gap-3">
            <img
              src={founderPhoto}
              alt=""
              className="size-12 shrink-0 rounded-full object-cover"
            />
            <div className="leading-tight">
              <span className="block font-semibold">{FOUNDER_NOTE.name}</span>
              <span className="text-sm text-secondary">
                {FOUNDER_NOTE.role}
              </span>
            </div>
          </div>
        </div>
        <Button
          variant="success"
          className="w-full mt-2"
          onClick={onClose}
          data-testid="setup-welcome-start"
        >
          Let's set things up
        </Button>
      </div>
    </DialogContent>
  </Dialog>
);
