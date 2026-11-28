import { organizationKindInfo } from "@/lib/organizationType";
import { OrganizationKind, organizationKinds } from "@repo/lib";
import { Button, Input, Option } from "@repo/ui";
import { ReactNode, useState } from "react";
import { FaBuilding, FaChurch, FaHandsHelping, FaShapes } from "react-icons/fa";

import { OnboardingShell } from "./OnboardingShell";

const kindIcons: Record<OrganizationKind, ReactNode> = {
  church: <FaChurch className="text-[#D98A1C]" />,
  ministry: <FaHandsHelping className="text-[#E4572E]" />,
  venue: <FaBuilding className="text-[#0D99FF]" />,
  other: <FaShapes className="text-[#6C5CE7]" />,
};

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
  // Only "Something else" stays picked, as the rest move on when tapped
  const [kind, setKind] = useState<OrganizationKind | undefined>(
    initialKind === "other" ? "other" : undefined,
  );
  const [other, setOther] = useState(initialOther ?? "");

  return (
    <OnboardingShell
      title="About you"
      step={step}
      totalSteps={totalSteps}
      heading="What kind of group are you with?"
      subheading="So we can set things up for you. You can change this later."
      note="* Non-religious organizations won't see faith features like song lyrics and scriptures."
      footer={
        kind === "other" ? (
          <div className="flex justify-end">
            <Button
              variant="success"
              onClick={() =>
                onDone({ kind: "other", other: other.trim() || undefined })
              }
              data-testid="onboarding-about-continue"
            >
              Continue
            </Button>
          </div>
        ) : undefined
      }
    >
      <div
        role="radiogroup"
        aria-label="What kind of group are you with?"
        className="grid w-full grid-cols-2 gap-2"
        data-testid="onboarding-step-about"
      >
        {organizationKinds.map((value) => {
          const info = organizationKindInfo[value];
          return (
            <Option
              key={value}
              role="radio"
              className="flex flex-col items-center gap-1 px-2 py-4 text-center"
              title={
                <span className="flex flex-col items-center gap-2">
                  <span className="text-3xl">{kindIcons[value]}</span>
                  <span>
                    {info.title}
                    {value === "venue" && "*"}
                  </span>
                </span>
              }
              description={info.description}
              selected={kind === value}
              onClick={() => {
                setKind(value);
                if (value !== "other") onDone({ kind: value });
              }}
              testId={`onboarding-about-${value}`}
            />
          );
        })}
        {kind === "other" && (
          <Input
            autoFocus
            className="col-span-2"
            value={other}
            maxLength={200}
            onChange={(e) => setOther(e.target.value)}
            placeholder="e.g. Hospital chaplaincy"
            aria-label="What kind of group is it?"
            data-testid="onboarding-about-other-text"
          />
        )}
      </div>
    </OnboardingShell>
  );
};
