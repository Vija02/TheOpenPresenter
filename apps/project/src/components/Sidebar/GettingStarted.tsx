import { summonCue } from "@/containers/Dashboard/DashboardCueGuide";
import { useSaveOnboardingAnswers } from "@/lib/useSaveOnboardingAnswers";
import { isGuideActive, restartGuidePatch } from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import { Mascot, useOverlayToggle } from "@repo/ui";
import { useLocation } from "wouter";

export const GettingStarted = ({ slug }: { slug: string }) => {
  const { data, saved, save } = useSaveOnboardingAnswers();
  const [location, navigate] = useLocation();
  const { isOpen, onToggle } = useOverlayToggle();

  if (!data || !saved.completedAt || !saved.welcomeSeenAt) return null;
  if (isGuideActive(saved)) return null;

  const ask = async () => {
    captureEvent("cue_guide_summoned");
    if (isOpen) onToggle?.();
    await save(restartGuidePatch);
    summonCue();
    if (location !== `/o/${slug}`) navigate(`/o/${slug}`);
  };

  return (
    <button
      type="button"
      onClick={ask}
      className="mt-auto flex items-center gap-4 p-3 border-t border-stroke text-left cursor-pointer hover:bg-surface-primary-hover"
      data-testid="getting-started"
    >
      <Mascot mood="hello" size={28} />
      Getting started
    </button>
  );
};
