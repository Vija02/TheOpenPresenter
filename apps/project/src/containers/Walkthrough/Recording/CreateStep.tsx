import { Button, DialogBody, DialogFooter, OptionGroup } from "@repo/ui";
import { ReactNode } from "react";

import { WalkthroughHeader } from "../WalkthroughHeader";

export const CreateStep = ({
  noun,
  step,
  value,
  onChange,
  error,
  onBack,
  onNext,
  isLoading,
}: {
  noun: string;
  step: number;
  value: boolean;
  onChange: (value: boolean) => void;
  error: ReactNode;
  onBack: () => void;
  onNext: () => void;
  isLoading: boolean;
}) => (
  <>
    <WalkthroughHeader
      step={step}
      totalSteps={step}
      title={`Want us to create each ${noun} for you?`}
      description={`This ${noun} will automatically be recorded.`}
    />
    <DialogBody>
      <div className="stack-col items-stretch gap-3 py-1">
        <OptionGroup<boolean>
          aria-label={`Create each ${noun} for you?`}
          value={value}
          onValueChange={onChange}
          options={[
            {
              value: true,
              title: "Yes, set it up for me",
              description:
                "The next one is always waiting in Projects, ready to fill in. You can also set a template to start from.",
            },
            {
              value: false,
              title: "No, I'll create my own",
              description:
                "Each one records as long as you pick the right category. We'll show you next.",
            },
          ]}
        />
        {error}
      </div>
    </DialogBody>
    <DialogFooter>
      <Button variant="ghost" onClick={onBack}>
        Back
      </Button>
      <Button variant="success" onClick={onNext} isLoading={isLoading}>
        Next
      </Button>
    </DialogFooter>
  </>
);
