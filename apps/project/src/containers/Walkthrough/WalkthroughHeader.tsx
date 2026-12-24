import { DialogDescription, DialogHeader, DialogTitle } from "@repo/ui";

export const WalkthroughHeader = ({
  step,
  totalSteps,
  title,
  description,
}: {
  step?: number;
  totalSteps?: number;
  title: string;
  description: string;
}) => (
  <DialogHeader>
    {step !== undefined && (
      <p className="text-xs font-semibold uppercase tracking-wide text-tertiary">
        Step {step} of {totalSteps}
      </p>
    )}
    <DialogTitle>{title}</DialogTitle>
    <DialogDescription>{description}</DialogDescription>
  </DialogHeader>
);
