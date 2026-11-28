import { projectName } from "@repo/config";
import { Logo } from "@repo/ui";
import * as React from "react";
import { useEffect, useState } from "react";
import { FaArrowLeft } from "react-icons/fa";

export type OnboardingShellProps = {
  title: string;
  /** 1-based index of the step the user is on. */
  step: number;
  totalSteps: number;
  heading: React.ReactNode;
  subheading?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Under the card; inside it on phones, where there's no card */
  note?: React.ReactNode;
  onBack?: () => void;
  backDisabled?: boolean;
  backTestId?: string;
};

/** A full-page frame for onboarding */
export const OnboardingShell = ({
  title,
  step,
  totalSteps,
  heading,
  subheading,
  children,
  footer,
  note,
  onBack,
  backDisabled,
  backTestId,
}: OnboardingShellProps) => {
  useEffect(() => {
    document.title = `${title} | ${projectName}`;
  }, [title]);

  return (
    <div className="min-h-dvh flex flex-col bg-surface-secondary">
      <div className="w-full bg-black">
        <div className="max-w-xl mx-auto px-5 py-4 flex justify-center">
          <Logo height="32px" />
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-none md:items-center md:px-5 md:py-10">
        <div className="flex-1 flex flex-col w-full bg-surface-primary md:flex-none md:max-w-xl md:overflow-clip md:rounded-lg md:border md:border-stroke md:shadow-sm">
          <OnboardingProgress step={step} totalSteps={totalSteps} />

          <div className="flex-1 px-5 pt-6 pb-8 md:px-8">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                disabled={backDisabled}
                className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-sm text-secondary hover:text-primary disabled:cursor-default disabled:opacity-50"
                data-testid={backTestId}
              >
                <FaArrowLeft className="size-3" />
                Back
              </button>
            )}
            <h1 className="text-2xl font-bold">{heading}</h1>
            {subheading != null && (
              <p className="text-secondary mt-2">{subheading}</p>
            )}

            <div className="mt-6">{children}</div>
            {note != null && (
              <p className="mt-4 text-sm text-tertiary md:hidden">{note}</p>
            )}
          </div>

          {footer != null && (
            // On mobile it stays on screen while long steps scroll under it
            <div className="sticky bottom-0 z-10 border-t border-stroke bg-surface-primary px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:static md:rounded-b-lg md:px-8 md:pb-4">
              {footer}
            </div>
          )}
        </div>
        {note != null && (
          <p className="mt-4 hidden max-w-xl px-1 text-center text-sm text-tertiary md:block">
            {note}
          </p>
        )}
      </div>
    </div>
  );
};

// Each step mounts its own bar, so remember where the last one got to
let lastProgress = 0;

const OnboardingProgress = ({
  step,
  totalSteps,
}: {
  step: number;
  totalSteps: number;
}) => {
  const target = (step / totalSteps) * 100;
  const [width, setWidth] = useState(lastProgress);

  useEffect(() => {
    // A frame at the old width first, so the change animates
    const frame = requestAnimationFrame(() => setWidth(target));
    lastProgress = target;
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <div
      className="h-1 w-full bg-surface-tertiary"
      role="progressbar"
      aria-valuenow={step}
      aria-valuemin={1}
      aria-valuemax={totalSteps}
      aria-label={`Step ${step} of ${totalSteps}`}
    >
      <div
        className="h-full bg-fill-success transition-[width] duration-500 ease-out motion-reduce:transition-none"
        style={{ width: `${width}%` }}
      />
    </div>
  );
};
