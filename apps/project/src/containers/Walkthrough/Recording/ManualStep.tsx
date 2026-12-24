import { ManualRecordingSteps } from "@/containers/Recordings/ManualRecordingSteps";
import { Button, DialogBody, DialogFooter } from "@repo/ui";

import { WalkthroughHeader } from "../WalkthroughHeader";

export const ManualStep = ({
  noun,
  totalSteps,
  onJustManual,
  onNext,
}: {
  noun: string;
  totalSteps: number;
  onJustManual: () => void;
  onNext: () => void;
}) => (
  <>
    <WalkthroughHeader
      step={1}
      totalSteps={totalSteps}
      title="Set up recording"
      description={`It saves what's on your screens during a ${noun}, so you can watch it back later.`}
    />
    <DialogBody>
      <div className="stack-col items-stretch gap-4 py-1">
        <ManualRecordingSteps className="text-sm sm:grid sm:grid-cols-2 sm:gap-x-8 sm:gap-y-3 sm:space-y-0" />
        <p className="text-sm text-secondary">
          Watch it back later from <b>Recordings</b> in the menu. We can also
          record every {noun} for you, so nobody has to remember.
        </p>
      </div>
    </DialogBody>
    <DialogFooter className="max-sm:flex-col-reverse max-sm:items-stretch">
      <Button variant="ghost" onClick={onJustManual}>
        I'll record manually
      </Button>
      <Button variant="success" onClick={onNext}>
        Set up automatic recording
      </Button>
    </DialogFooter>
  </>
);
