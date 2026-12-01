import {
  OrganizationType,
  useMergeOnboardingDataMutation,
} from "@repo/graphql";
import {
  GuideStep,
  OnboardingData,
  isGuideActive,
  parseOnboardingData,
} from "@repo/lib";
import { captureEvent } from "@repo/observability/initAnalytics";
import { useData, usePluginMetaData } from "@repo/shared";
import {
  Button,
  CueCorner,
  CueHint,
  CueScreen,
  CueSkip,
  CueSpotlight,
  useIsMobile,
} from "@repo/ui";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";

import { useMobileSidebar } from "../../contexts/mobileSidebar";
import { useNavigateWithParams } from "../../hooks/useNavigateWithParams";

type PluginEntry = { plugin: string; pluginData?: any };

const dialog = '[data-slot="dialog-content"]';
const importView = `${dialog}:has([data-cue="lyrics-import-preview"])`;

/**
 * The imported song is ready, so the rest can be dimmed. A new song still
 * needs its lyrics typed, so that dialog stays usable
 */
const focusInImport = (hint: CueHint): CueHint[] => [
  { ...hint, target: `${importView} ${hint.target}` },
  { ...hint, cutout: dialog },
];

export const ProjectCueGuide = () => {
  const {
    currentUser,
    isPublicAccess,
    screenGuestSession,
    projectSlug,
    organizationType,
  } = usePluginMetaData();
  const isVenue = organizationType === OrganizationType.Venue;
  const saved = parseOnboardingData(currentUser?.onboardingData);
  const [, mergeOnboardingData] = useMergeOnboardingDataMutation();
  const data = useData();

  // Saved straight away; this keeps the UI from waiting on the round trip
  const [step, setStep] = useState<GuideStep | null>(null);
  const [skipped, setSkipped] = useState(false);
  // Hides straight away, without waiting for the save to come back
  const [closed, setClosed] = useState(false);

  const save = (patch: Partial<OnboardingData>) =>
    mergeOnboardingData({ patch }).catch(() => {});

  const scenes = Object.entries(data.data)
    .filter(([, value]) => value.type === "scene")
    .map(([id, value]) => ({
      id,
      plugins: Object.values(
        (value as { children?: Record<string, PluginEntry> }).children ?? {},
      ),
    }));
  const lyricsScene = scenes.find((s) =>
    s.plugins.some((p) => p.plugin === "lyrics-presenter"),
  );
  const slidesScene = scenes.find((s) =>
    s.plugins.some((p) => p.plugin === "slides"),
  );
  const songs = lyricsScene?.plugins.find(
    (p) => p.plugin === "lyrics-presenter",
  )?.pluginData?.songs;
  const songCount = Array.isArray(songs) ? songs.length : 0;
  const newestSongId: string | undefined =
    songCount > 0 ? songs[songCount - 1]?.id : undefined;

  const noun = isVenue ? "event" : "service";

  // Only in the project Cue made. Arriving from the dashboard starts with a welcome
  const savedStep = saved.guideStep;
  const current: GuideStep =
    step ??
    (!savedStep || savedStep === "intro" || savedStep === "openProject"
      ? "welcome"
      : savedStep);
  const active =
    !closed &&
    (!!step ||
      (isGuideActive(saved) && saved.guideProjectSlug === projectSlug));

  const goTo = (next: GuideStep, patch: Partial<OnboardingData> = {}) => {
    setStep(next);
    save({ guideStep: next, ...patch });
  };

  // What was there when the step started, to spot a new song
  const loaded = scenes.length > 0;
  const songsAtStart = useRef(songCount);
  // The sample already has songs, so it waits for a new one
  const songAdded = () => songCount > songsAtStart.current;

  useEffect(() => {
    songsAtStart.current = songCount;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, loaded]);

  useEffect(() => {
    if (!active || !loaded) return;
    if (current === "addContent" && songAdded()) {
      goTo("showSong", { songAddedAt: new Date().toISOString() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, loaded, current, songCount]);

  const [previewSeen, setPreviewSeen] = useState(false);
  const [aiTried, setAiTried] = useState(false);
  useEffect(() => {
    if (!active || current !== "addContent") return;
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('[data-cue="lyrics-ai-format"]')) {
        setAiTried(true);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [active, current]);

  // The tour lets them open any scene, so bring them back to the one Cue needs
  const [location] = useLocation();
  const navigate = useNavigateWithParams();
  const neededScene =
    current === "tryLyric"
      ? (isVenue ? slidesScene : lyricsScene)?.id
      : current === "addContent" && !isVenue
        ? lyricsScene?.id
        : undefined;
  useEffect(() => {
    if (active && neededScene && !location.includes(neededScene)) {
      navigate(`/${neededScene}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, neededScene]);

  // Phones keep the scene list in the drawer
  const isMobile = useIsMobile();
  const { open: openDrawer, close: closeDrawer } = useMobileSidebar();
  useEffect(() => {
    if (!active || !isMobile || current !== "tourScenes") return;
    openDrawer();
    return closeDrawer;
  }, [active, isMobile, current, openDrawer, closeDrawer]);

  // Moves on straight away: once clicked, the ring would jump to another slide
  useEffect(() => {
    if (!active || current !== "tryLyric") return;
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('[data-testid="slide-container"]')) {
        goTo("showPreview", { lyricShownAt: new Date().toISOString() });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, current]);

  if (!currentUser || isPublicAccess || screenGuestSession) return null;

  if (skipped) {
    return (
      <CueCorner
        mood="tip"
        title="No problem!"
        actions={
          <Button size="sm" onClick={() => setSkipped(false)}>
            Got it
          </Button>
        }
        data-testid="cue-skipped"
      >
        If you'd like a hand later, press <b>Getting started</b> on your
        Projects page.
      </CueCorner>
    );
  }

  if (!active) return null;
  const skip = () => {
    captureEvent("cue_guide_skipped", { step: current });
    setSkipped(true);
    setClosed(true);
    setStep(null);
    save({ guideSkippedAt: new Date().toISOString() });
  };
  const skipLink = <CueSkip onClick={skip} />;

  switch (current) {
    case "welcome":
      return (
        <CueScreen
          mood="hello"
          title={`Welcome to your sample ${noun}!`}
          primary={
            <Button
              variant="success"
              onClick={() => goTo("tourScenes")}
              data-testid="cue-welcome-next"
            >
              Show me around
            </Button>
          }
          secondary={skipLink}
          data-testid="cue-welcome"
        >
          {isVenue
            ? "I've filled it with slides and a video. Let me show you around."
            : "I've filled it with lyrics, slides, and some other things. Let me show you around."}
        </CueScreen>
      );

    case "tourScenes": {
      const hint = {
        title: `This is where you'll find everything in your ${noun}`,
        children: isVenue
          ? "Slides, videos and more. Click one to open it."
          : "Lyrics, slides and more. Click one to open it.",
        aside: skipLink,
        actions: (
          <Button
            size="sm"
            variant="success"
            onClick={() => goTo("tryLyric")}
            data-testid="cue-next"
          >
            Next
          </Button>
        ),
      };
      return (
        <CueSpotlight
          hints={[
            {
              ...hint,
              target: '[data-testid="scenes-section"]',
              side: "right" as const,
              "data-testid": "cue-tour-scenes",
            },
            {
              ...hint,
              target: '[data-cue="scenes-list"]',
              side: "right" as const,
              "data-testid": "cue-tour-scenes",
            },
          ]}
          fallback={<CueCorner mood="tip" {...hint} />}
        />
      );
    }

    case "tryLyric": {
      const hint = {
        title: "Now let's try clicking this slide",
        children: "Then keep an eye on your screen.",
        aside: skipLink,
      };
      return (
        <CueSpotlight
          hints={[
            {
              ...hint,
              target: '[data-testid="slide-container"]:not([aria-current])',
              "data-testid": "cue-try-lyric",
            },
          ]}
          fallback={
            <CueCorner mood="tip" {...hint}>
              Open <b>{isVenue ? "Slides" : "Lyrics"}</b> in the list on the
              left, then click one.
            </CueCorner>
          }
        />
      );
    }

    case "addContent": {
      if (!lyricsScene || songAdded()) return null;
      return (
        <CueSpotlight
          hints={[
            {
              target:
                '[data-cue="lyrics-import-preview"]:has([data-cue="lyrics-ai-format"][aria-busy="true"])',
              cutout: '[data-slot="dialog-content"]',
              mood: "thinking",
              title: "Tidying it up for you...",
              children: "Watch the slides change as I go.",
              aside: skipLink,
              "data-testid": "cue-ai-working",
            },
            ...(previewSeen
              ? []
              : [
                  {
                    target: '[data-cue="lyrics-import-preview"]',
                    cutout: '[data-slot="dialog-content"]',
                    near: true,
                    title: "Here's what you'll get",
                    children: "Each part of the song becomes its own slide.",
                    aside: skipLink,
                    actions: (
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => setPreviewSeen(true)}
                        data-testid="cue-next"
                      >
                        Next
                      </Button>
                    ),
                    "data-testid": "cue-import-preview",
                  },
                ]),
            ...(aiTried
              ? []
              : focusInImport({
                  target: '[data-cue="lyrics-ai-format"]',
                  title: "Want me to tidy it up?",
                  children:
                    "Press AI Format and I'll split the lyrics into neat slides. You can always change them after.",
                  aside: skipLink,
                  actions: (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAiTried(true)}
                      data-testid="cue-ai-skip"
                    >
                      No thanks
                    </Button>
                  ),
                  "data-testid": "cue-ai-format",
                })),
            ...focusInImport({
              target: '[data-cue="lyrics-add-song"]',
              title: "Looks right?",
              children: "Then add it to your service.",
              aside: skipLink,
              "data-testid": "cue-add-song",
            }),
            {
              target: '[data-cue="lyrics-search-results"]',
              cutout: '[data-slot="dialog-content"]',
              title: "Click a song to import it",
              children:
                "Can't find the song you're looking for? Try searching for 'Heart of Worship' to test it out.",
              aside: skipLink,
              "data-testid": "cue-pick-song",
            },
            {
              target: '[data-cue="lyrics-search"]',
              cutout:
                '[data-testid="ly-landing"], [data-slot="dialog-content"]',
              near: true,
              title: "Find a song you know",
              children:
                "Search for a song you know and import it from the list.",
              aside: skipLink,
              "data-testid": "cue-search-song",
            },
            {
              target: '[data-testid="ly-toolbar-add-song"]',
              title: "Now let's try adding a song yourself",
              children: "Press Add to find one.",
              aside: skipLink,
              "data-testid": "cue-open-add-song",
            },
          ]}
          fallback={
            <CueCorner
              mood="tip"
              title="Let's add a song"
              aside={skipLink}
              data-testid="cue-open-lyrics"
            >
              Open <b>Lyrics Presenter</b> in the list on the left.
            </CueCorner>
          }
        />
      );
    }

    case "showSong": {
      const hint = {
        mood: "cheer" as const,
        title: "Here's your song!",
        children:
          "Each part became its own slide, ready to click when it's sung.",
        aside: skipLink,
        actions: (
          <Button
            size="sm"
            variant="success"
            onClick={() => goTo("done")}
            data-testid="cue-next"
          >
            Next
          </Button>
        ),
        "data-testid": "cue-show-song",
      };
      return (
        <CueSpotlight
          hints={[{ ...hint, target: `[data-song-id="${newestSongId}"]` }]}
          fallback={<CueCorner {...hint} />}
        />
      );
    }

    case "showPreview": {
      const next = (
        <Button
          size="sm"
          variant="success"
          onClick={() => goTo(lyricsScene ? "addContent" : "done")}
          data-testid="cue-next"
        >
          Next
        </Button>
      );
      const hint = {
        target: '[data-testid="preview-panel"]',
        mood: "cheer" as const,
        title: "There it is!",
        children: "You can see a preview of what the screen looks like here.",
      };
      return (
        <CueSpotlight
          hints={[
            {
              ...hint,
              aside: skipLink,
              actions: next,
              "data-testid": "cue-preview",
            },
            // Phones have no preview; the live slide is marked instead
            {
              ...hint,
              target: '[data-testid="slide-container"][aria-current]',
              children:
                "Your screen changed straight away. The red box shows what everyone sees on the projector.",
              aside: skipLink,
              actions: next,
              "data-testid": "cue-preview",
            },
          ]}
          fallback={
            <CueCorner
              mood={hint.mood}
              title={hint.title}
              aside={skipLink}
              actions={next}
            >
              {hint.children}
            </CueCorner>
          }
        />
      );
    }

    case "done":
      return (
        <CueScreen
          mood="cheer"
          title="That's the basics!"
          primary={
            <Button
              variant="success"
              onClick={finish}
              data-testid="cue-done-close"
            >
              Done
            </Button>
          }
          data-testid="cue-done"
        >
          Have a play around. You can create a new {noun} file when you're
          ready. If you'd like more help, press <b>Getting started</b> on your
          Projects page.
        </CueScreen>
      );

    default:
      return null;
  }

  function finish() {
    captureEvent("cue_guide_done");
    setClosed(true);
    setStep(null);
    save({ guideStep: "done", guideDoneAt: new Date().toISOString() });
  }
};
