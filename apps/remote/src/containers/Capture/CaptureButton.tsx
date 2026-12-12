import { Button, OverlayToggle } from "@repo/ui";

import { useCapture } from "../../contexts/capture";
import RecordingModal from "./RecordingModal";

export const CaptureButton = ({
  withLabel = false,
}: {
  withLabel?: boolean;
}) => {
  const { enabled, runningTake } = useCapture((s) => ({
    enabled: s.enabled,
    runningTake: s.runningTake,
  }));
  if (!enabled) return null;

  const label = runningTake ? "Recording" : "Record";
  return (
    <OverlayToggle
      toggler={({ onToggle }) => (
        <Button
          onClick={onToggle}
          variant="ghost"
          size={withLabel ? "sm" : "xs"}
          title={label}
          aria-label={withLabel ? undefined : label}
        >
          {/* An svg, so it's sized and spaced like the other icons */}
          <svg
            viewBox="0 0 16 16"
            aria-hidden
            className={
              runningTake
                ? "rt--capture-icon rt--capture-icon--recording"
                : "rt--capture-icon"
            }
          >
            <circle cx="8" cy="8" r="5" fill="currentColor" />
          </svg>
          {withLabel && "Manage recordings"}
        </Button>
      )}
    >
      <RecordingModal />
    </OverlayToggle>
  );
};
