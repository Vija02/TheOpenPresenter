import { organizationKindInfo } from "@/lib/organizationType";
import { OrganizationKind, organizationKinds } from "@repo/lib";
import { Button, Input, Option } from "@repo/ui";
import { useState } from "react";

import { OnboardingShell } from "./OnboardingShell";

export type AboutStepResult = {
  kind: OrganizationKind;
  other?: string;
};

export type AboutStepProps = {
  step: number;
  totalSteps: number;
  initialKind?: OrganizationKind;
  initialOther?: string;
  onDone: (result: AboutStepResult) => void;
};

export const AboutStep = ({
  step,
  totalSteps,
  initialKind,
  initialOther,
  onDone,
}: AboutStepProps) => {
  const [kind, setKind] = useState<OrganizationKind | undefined>(initialKind);
  const [other, setOther] = useState(initialOther ?? "");

  const canContinue = kind !== undefined;

  return (
    <OnboardingShell
      title="About you"
      step={step}
      totalSteps={totalSteps}
      heading="What kind of group are you with?"
      subheading="So we can set things up for you. You can change this later."
      footer={
        <div className="flex justify-end">
          <Button
            variant="success"
            disabled={!canContinue}
            onClick={() =>
              kind &&
              onDone({
                kind,
                other: kind === "other" ? other.trim() || undefined : undefined,
              })
            }
            data-testid="onboarding-about-continue"
          >
            Continue
          </Button>
        </div>
      }
    >
      <div
        role="radiogroup"
        aria-label="What kind of group are you with?"
        className="stack-col gap-2 w-full"
        data-testid="onboarding-step-about"
      >
        {organizationKinds.map((value) => {
          const info = organizationKindInfo[value];
          return (
            <Option
              key={value}
              role="radio"
              size="sm"
              className="w-full"
              title={info.title}
              description={info.description}
              selected={kind === value}
              onClick={() => setKind(value)}
              testId={`onboarding-about-${value}`}
            />
          );
        })}
        {kind === "venue" && (
          <p
            className="text-sm text-secondary"
            data-testid="onboarding-about-venue-note"
          >
            We'll hide faith-related features like song lyrics and scriptures.
            You can change this later in settings.
          </p>
        )}
        {kind === "other" && (
          <Input
            autoFocus
            value={other}
            maxLength={200}
            onChange={(e) => setOther(e.target.value)}
            placeholder="e.g. Hospital chaplaincy"
            aria-label="What kind of group is it?"
            data-testid="onboarding-about-other"
          />
        )}
      </div>
    </OnboardingShell>
  );
};
