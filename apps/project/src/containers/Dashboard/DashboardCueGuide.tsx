import { useSaveOnboardingAnswers } from "@/lib/useSaveOnboardingAnswers";
import { useCreateTryItProjectMutation } from "@repo/graphql";
import { GuideStep, extractError, isGuideActive } from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import {
  Button,
  CueChoice,
  CueCorner,
  CueScreen,
  CueSkip,
  CueSpotlight,
  useIsMobile,
} from "@repo/ui";
import { generateSlug } from "random-word-slugs";
import { useEffect, useState } from "react";
import { FaRegCompass } from "react-icons/fa";
import { toast } from "react-toastify";

const SUMMON_EVENT = "cue:summon";
export const summonCue = () => window.dispatchEvent(new Event(SUMMON_EVENT));

export type DashboardCueGuideProps = {
  organizationId?: string;
  organizationSlug: string;
  isVenue: boolean;
  /** Undefined while loading */
  projectSlugs?: string[];
  refetchProjects: () => void;
};

export const DashboardCueGuide = ({
  organizationId,
  organizationSlug,
  isVenue,
  projectSlugs,
  refetchProjects,
}: DashboardCueGuideProps) => {
  const { data, saved, save } = useSaveOnboardingAnswers();
  // Saved straight away; this keeps the UI from waiting on the round trip
  const [local, setLocal] = useState<{
    step: GuideStep;
    projectSlug?: string;
  } | null>(null);
  const [skipped, setSkipped] = useState(false);
  // Hides straight away, without waiting for the save to come back
  const [closed, setClosed] = useState(false);
  const isMobile = useIsMobile();
  useEffect(() => {
    const onSummon = () => {
      setLocal(null);
      setSkipped(false);
      setClosed(false);
    };
    window.addEventListener(SUMMON_EVENT, onSummon);
    return () => window.removeEventListener(SUMMON_EVENT, onSummon);
  }, []);
  const [busy, setBusy] = useState(false);

  const [, createTryItProject] = useCreateTryItProjectMutation();

  if (!data || !projectSlugs) return null;

  if (skipped) {
    const note = {
      mood: "tip" as const,
      title: "No problem!",
      actions: (
        <Button
          size="sm"
          onClick={() => {
            setSkipped(false);
            setClosed(true);
          }}
        >
          Got it
        </Button>
      ),
      "data-testid": "cue-skipped",
    };
    // On phones it's in the menu, so there's nothing to point at
    if (isMobile) {
      return (
        <CueCorner {...note}>
          If you'd like a hand later, press <b>Getting started</b> in the menu.
        </CueCorner>
      );
    }
    return (
      <CueSpotlight
        passive
        hints={[
          {
            ...note,
            target: '[data-testid="getting-started"]',
            side: "right",
            children: (
              <span>
                If you'd like a hand later, press <b>Getting started</b>.
              </span>
            ),
          },
        ]}
      />
    );
  }

  if (closed || !isGuideActive(saved)) return null;

  const projectSlug = local?.projectSlug ?? saved.guideProjectSlug;
  // Starts over if the project Cue made is gone
  const hasProject =
    !!projectSlug &&
    (!!local?.projectSlug || projectSlugs.includes(projectSlug));
  const savedStep = local?.step ?? saved.guideStep ?? "intro";
  const current: GuideStep = hasProject ? savedStep : "intro";

  const noun = isVenue ? "event" : "service";
  const projectUrl = `/app/${organizationSlug}/${projectSlug}`;

  const skip = () => {
    captureEvent("cue_guide_skipped", { step: current });
    setSkipped(true);
    save({ guideSkippedAt: new Date().toISOString() });
  };
  const skipButton = <CueSkip onClick={skip} />;

  const makeSample = async () => {
    const created = await createTryItProject({
      organizationId,
      slug: generateSlug(),
    });
    return created?.createTryItProject?.projectSlug;
  };

  const explore = async () => {
    if (busy || !organizationId) return;
    setBusy(true);
    captureEvent("cue_guide_started", { mode: "explore" });
    try {
      const slug = await makeSample();
      if (!slug) throw new Error("Couldn't make the project");
      setLocal({ step: "openProject", projectSlug: slug });
      refetchProjects();
      await save({
        guideStep: "openProject",
        guideMode: "explore",
        guideProjectSlug: slug,
        sampleOpenedAt: new Date().toISOString(),
      });
    } catch (e) {
      toast.error(extractError(e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (current === "intro") {
    return (
      <CueScreen
        mood="hello"
        title="Hi, I'm Cue!"
        body={
          <CueChoice
            icon={<FaRegCompass />}
            title="Look around"
            description={`Play with a sample ${noun} that's already filled in`}
            busy={busy}
            disabled={busy}
            onClick={explore}
            data-testid="cue-choose-explore"
          />
        }
        secondary={skipButton}
        data-testid="cue-intro"
      >
        I'll help you get going. What would you like to do first?
      </CueScreen>
    );
  }

  const open = () => {
    captureEvent("cue_guide_opened_project", { mode: "explore" });
    window.location.href = projectUrl;
  };

  // Points at the card, so they know where to find it next time
  const isNew = current === "openProject";
  const hint = {
    mood: isNew ? ("cheer" as const) : ("tip" as const),
    title: isNew ? `I've made you a sample ${noun}!` : "Let's finish your tour",
    children: isNew ? (
      <span>
        Here it is in your Projects list. Next time, press <b>New</b> to make
        one yourself.
      </span>
    ) : (
      "Open it and I'll pick up where we left off."
    ),
    aside: skipButton,
    actions: (
      <Button
        size="sm"
        variant="success"
        onClick={open}
        data-testid="cue-open-project"
      >
        Open it
      </Button>
    ),
    "data-testid": isNew ? "cue-project-ready" : "cue-continue",
  };
  return (
    <CueSpotlight
      hints={[{ ...hint, target: `[data-project-slug="${projectSlug}"]` }]}
      fallback={<CueCorner {...hint} />}
    />
  );
};
