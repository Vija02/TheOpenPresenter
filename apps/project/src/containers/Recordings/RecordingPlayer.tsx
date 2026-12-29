import { Button, DialogPortalContainerContext, useMediaQuery } from "@repo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MdArrowBack, MdIosShare, MdOpenInNew } from "react-icons/md";
import { Link, useSearchParams } from "wouter";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { AudioPanel } from "./audio/AudioPanel";
import { useAudio, useCanPlayAudio } from "./audio/useAudio";
import { formatDay } from "./format";
import { MomentsPanel } from "./moments/MomentsPanel";
import { momentAt, toMoments } from "./moments/moments";
import { ShareDialog } from "./share/ShareDialog";
import { CameraView } from "./stage/CameraView";
import { Stage, type View } from "./stage/Stage";
import { autoCamera } from "./stage/autoView";
import { Timeline } from "./timeline/Timeline";
import { useTimelineView } from "./timeline/useTimelineView";
import { PhonePlayer } from "./transport/PhonePlayer";
import { type SoundSource, Transport } from "./transport/Transport";
import { usePlayback } from "./transport/usePlayback";
import {
  readPlace,
  useAutoplay,
  useRememberPlace,
} from "./transport/useResume";
import { useShortcuts } from "./transport/useShortcuts";
import { useVolume } from "./transport/useVolume";
import { useRecordingInputs } from "./useRecordingInputs";
import { useReplay } from "./useReplay";
import type { OrganizationSession } from "./useSessions";

const LOW_QUERY = "(max-height: 26rem)";
const WIDE_QUERY = "(min-width: 64rem)";
/** The most the server replays in one go */
const MAX_REPLAY_MS = 12 * 60 * 60_000;
/** Small views playing at once; any more show stills */
const LIVE_TILES = 3;
const SLIDES = "slides";

const useViewPrefs = create<{
  prefersSlides: boolean;
  channelsOpen: boolean;
  set: (
    prefs: Partial<{ prefersSlides: boolean; channelsOpen: boolean }>,
  ) => void;
}>()(
  persist(
    (set) => ({
      prefersSlides: false,
      channelsOpen: false,
      set: (prefs) => set(prefs),
    }),
    { name: "top-recording-view" },
  ),
);

export const RecordingPlayer = ({
  session,
  orgSlug,
  review,
}: {
  session: Pick<
    OrganizationSession,
    | "id"
    | "projectName"
    | "projectSlug"
    | "startedAt"
    | "endedAt"
    | "inProgress"
  > &
    Partial<Pick<OrganizationSession, "projectDeleted">>;
  orgSlug: string;
  review?: { backHref: string; organizationName: string };
}) => {
  const [params, setParams] = useSearchParams();
  const outputId = params.get("output") ?? "1";
  const t = params.get("t");
  const started = new Date(session.startedAt).getTime();
  const ended = new Date(session.endedAt).getTime();
  const tooLong = ended - started > MAX_REPLAY_MS;
  const replayEnd = Math.min(ended, started + MAX_REPLAY_MS);

  const [resumed] = useState(() => readPlace(session.id, t));
  const startAt = resumed?.at ?? (t ? Number(t) : undefined);
  const replay = useReplay(
    session.startedAt,
    new Date(replayEnd).toISOString(),
    startAt,
    outputId,
  );
  const { frame, loaded, position, playing, speed, send } = replay;
  const shownOutput = replay.outputId ?? outputId;
  const whole = useMemo(
    () => ({ from: loaded?.from ?? started, to: loaded?.to ?? replayEnd }),
    [loaded, started, replayEnd],
  );
  const moments = useMemo(() => {
    if (!loaded) return [];
    const output = loaded.outputs.find((o) => o.id === shownOutput);
    return toMoments(loaded.moments, output?.programId ?? "1", loaded.to);
  }, [loaded, shownOutput]);
  const currentMoment = momentAt(moments, position);

  const {
    cameras,
    audio: devices,
    ready: inputsReady,
  } = useRecordingInputs(session.id, session.inProgress);
  const filmed = cameras.filter((c) => c.parts.length > 0);
  const recordedDevices = devices.filter((d) =>
    d.tracks.some((track) => track.parts.length > 0),
  );

  const prefs = useViewPrefs();
  const [pickedView, setPickedView] = useState<string | null>(null);
  const [keptCamera, setKeptCamera] = useState<string | null>(null);
  const auto = autoCamera(filmed, keptCamera, position);
  if (auto && auto !== keptCamera) setKeptCamera(auto);
  const mainId =
    [SLIDES, ...cameras.map((c) => c.id)].find((id) => id === pickedView) ??
    (prefs.prefersSlides ? SLIDES : (auto ?? SLIDES));
  const pickView = (id: string) => {
    setPickedView(id);
    prefs.set({ prefersSlides: id === SLIDES });
  };

  // One at a time: a camera's mic over the desk would echo
  const sources: SoundSource[] = [
    ...recordedDevices,
    ...filmed,
    {
      id: SLIDES,
      label: "Slides",
    },
  ].map(({ id, label }) => ({ id, label }));
  const [pickedSource, setPickedSource] = useState<string | null>(null);
  // Kept once it plays, as more can upload while listening
  const [keptSource, setKeptSource] = useState<string | null>(null);
  const canPlayAudio = useCanPlayAudio();
  const playable = canPlayAudio
    ? sources
    : sources.filter((s) => !devices.some((d) => d.id === s.id));
  const autoSource = (playable.find((s) => s.id === keptSource) ?? playable[0]!)
    .id;
  if (playing && inputsReady && keptSource !== autoSource)
    setKeptSource(autoSource);
  const source = sources.find((s) => s.id === pickedSource)?.id ?? autoSource;
  const sound = useVolume();

  const audio = useAudio({
    recordingId: session.id,
    devices,
    device:
      devices.find((d) => d.id === source) ?? recordedDevices[0] ?? devices[0],
    heard: devices.some((d) => d.id === source),
    level: sound.level,
    position,
    playing,
    speed,
  });

  const [loadingCameras, setLoadingCameras] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const onCameraLoading = useCallback(
    (id: string, loading: boolean) =>
      setLoadingCameras((ids) => {
        if (ids.has(id) === loading) return ids;
        const next = new Set(ids);
        if (loading) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  const pictureLoading =
    (!loaded && !replay.error) || loadingCameras.has(mainId);
  const soundLoading =
    sound.level > 0 &&
    (audio.buffering || (playing && loadingCameras.has(source)));

  const slidesLevel = source === SLIDES ? sound.level : 0;
  useEffect(() => {
    if (!loaded) return;
    frame.current?.contentWindow?.postMessage(
      {
        type: "preview:setMuted",
        muted: slidesLevel === 0,
        volume: slidesLevel,
      },
      window.location.origin,
    );
  }, [frame, loaded, slidesLevel]);

  const timeline = useTimelineView(whole, position);
  const playback = usePlayback(
    replay,
    moments,
    filmed.length === 0 && recordedDevices.length === 0,
    resumed?.speed,
  );
  useRememberPlace(
    { id: session.id, link: t, at: position, speed: playback.speed },
    whole.to,
  );
  // Playing from the very end would start over
  const atEnd = startAt !== undefined && startAt >= whole.to;
  // Not before it knows whose sound to play
  const touched = useAutoplay(!!loaded && inputsReady && !atEnd, playback.play);
  const { setMuted } = sound;
  const onSoundBlocked = useCallback(() => {
    if (touched.current) setMuted(true);
    else send({ type: "replay:pause" });
    return touched.current;
  }, [touched, setMuted, send]);
  const seek = (at: number) => {
    timeline.follow();
    send({ type: "replay:seek", at });
  };

  const root = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  useShortcuts(!!loaded, {
    toggle: playback.toggle,
    jump: (by) => position !== null && seek(position + by),
    previous: () => playback.previous && seek(playback.previous.at),
    next: () => playback.next && seek(playback.next.at),
    fullscreen: toggleFullscreen,
  });

  const low = useMediaQuery(LOW_QUERY);
  const wide = useMediaQuery(WIDE_QUERY);
  const layout = low ? "low" : wide ? "wide" : "phone";
  const [sharing, setSharing] = useState(false);

  const projectPath = `${orgSlug}/${session.projectSlug}`;
  const liveTiles = new Set(
    layout === "phone"
      ? []
      : cameras
          .filter((c) => c.id !== mainId)
          .slice(0, LIVE_TILES)
          .map((c) => c.id),
  );
  const views: View[] = [
    {
      id: SLIDES,
      label: "Slides",
      content: (
        <iframe
          ref={frame}
          src={`/render/${projectPath}?replay=1&renderer=1${review ? `&review=${session.id}` : ""}`}
          className="absolute inset-0 size-full border-0"
          allow="autoplay"
          title="Replay"
        />
      ),
    },
    ...cameras.map((camera) => ({
      id: camera.id,
      label: camera.label,
      idle:
        position !== null &&
        !camera.parts.some((p) => p.start <= position && position < p.end),
      // Out of sight on phones, so not worth downloading unless it's heard
      content: (layout !== "phone" ||
        camera.id === mainId ||
        camera.id === source) && (
        <CameraView
          camera={camera}
          position={position}
          playing={playing}
          speed={speed}
          // Heard even when small, so it has to play
          live={
            camera.id === mainId ||
            camera.id === source ||
            liveTiles.has(camera.id)
          }
          sound={camera.id === source ? sound : null}
          onSoundBlocked={onSoundBlocked}
          onLoading={onCameraLoading}
        />
      ),
    })),
  ];

  const note = tooLong
    ? "This recording is longer than 12 hours. Only the first 12 play."
    : loaded?.truncated
      ? "This recording is too long to replay in one go. It stops early."
      : null;

  const screenPicker = loaded && loaded.outputs.length > 1 && (
    <select
      className="h-7 max-w-28 rounded-sm border border-stroke px-1 text-xs sm:max-w-40"
      title="Which screen to watch"
      value={shownOutput}
      onChange={(e) => {
        const next = e.target.value;
        setParams(
          (current) => {
            current.set("output", next);
            return current;
          },
          { replace: true },
        );
      }}
    >
      {loaded.outputs.map((output) => (
        <option key={output.id} value={output.id}>
          {output.name}
        </option>
      ))}
    </select>
  );

  return (
    <DialogPortalContainerContext.Provider
      value={fullscreen ? root.current : null}
    >
      <div
        ref={root}
        className="fixed inset-0 isolate flex flex-col bg-white text-primary"
      >
        {!fullscreen && (
          <header className="flex h-12 shrink-0 items-center gap-3 border-b border-stroke px-3 text-sm">
            <Link
              href={review?.backHref ?? `/o/${orgSlug}/recordings`}
              aria-label={review ? "All sessions" : "All recordings"}
              className="flex shrink-0 items-center gap-1 text-secondary no-underline hover:text-primary hover:no-underline"
            >
              <MdArrowBack className="size-5" />
              <span className="hidden sm:inline">
                {review ? "Sessions" : "Recordings"}
              </span>
            </Link>
            <div className="hidden h-5 w-px shrink-0 bg-stroke sm:block" />
            <div className="min-w-0">
              <h1 className="truncate font-medium leading-tight">
                {session.projectName || "Untitled"}
              </h1>
              <p className="truncate text-[11px] leading-tight text-secondary md:hidden">
                {formatDay(started)}
              </p>
            </div>
            {review ? (
              <span className="truncate text-xs text-secondary">
                {review.organizationName}
              </span>
            ) : session.projectDeleted ? (
              <span className="shrink-0 text-xs text-secondary">
                Project deleted
              </span>
            ) : (
              <a
                href={`/app/${projectPath}`}
                target="_blank"
                rel="noreferrer"
                title="Open project"
                className="shrink-0 text-secondary hover:text-blue-600"
              >
                <MdOpenInNew className="size-4" />
              </a>
            )}
            <span className="hidden shrink-0 text-xs text-secondary md:inline">
              {formatDay(started)}
            </span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {layout !== "phone" && screenPicker}
              {!review && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Share"
                  disabled={!loaded}
                  onClick={() => setSharing(true)}
                >
                  <MdIosShare className="size-4" />
                  <span className="max-sm:hidden">Share</span>
                </Button>
              )}
            </div>
          </header>
        )}
        {replay.error && (
          <p
            role="alert"
            className="shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {replay.error}. Reload the page to try again.
          </p>
        )}
        {note && !fullscreen && (
          <p className="shrink-0 border-b border-stroke px-3 py-1 text-xs text-secondary">
            {note}
          </p>
        )}

        <Stage
          views={views}
          mainId={mainId}
          layout={layout}
          fullscreen={fullscreen}
          onPick={pickView}
          onToggle={() => loaded && playback.toggle()}
          onFullscreen={toggleFullscreen}
          screenPicker={screenPicker}
          loading={
            pictureLoading
              ? {}
              : soundLoading
                ? { label: "Loading sound" }
                : null
          }
          panel={
            <MomentsPanel
              loaded={loaded}
              failed={!!replay.error}
              moments={moments}
              current={currentMoment}
              position={position}
              className={
                layout === "phone" ? "" : "rounded-sm border border-stroke"
              }
              audio={
                layout !== "wide" &&
                (sources.length > 1 || audio.device) && (
                  <AudioPanel
                    audio={audio}
                    sources={sources}
                    source={source}
                    onSourceChange={setPickedSource}
                    position={position}
                  />
                )
              }
              onSeek={seek}
            />
          }
        />

        <div className="shrink-0">
          {recordedDevices.length > 0 && !canPlayAudio && (
            <p className="border-t border-stroke px-3 py-1 text-xs text-red-600">
              This browser can&apos;t play the recorded audio channels. Update
              it, or use Chrome, Edge or Firefox.
            </p>
          )}
          {layout === "phone" ? (
            <PhonePlayer
              ready={!!loaded}
              failed={!!replay.error}
              position={position}
              playing={playing}
              playback={playback}
              whole={whole}
              moments={moments}
              sound={sound}
              onSeek={seek}
            />
          ) : (
            <>
              <Transport
                ready={!!loaded}
                failed={!!replay.error}
                position={position}
                playing={playing}
                playback={playback}
                whole={whole}
                sound={sound}
                sources={sources}
                source={source}
                onSourceChange={setPickedSource}
                fullscreen={fullscreen}
                onFullscreen={toggleFullscreen}
                onSeek={seek}
              />
              <Timeline
                timeline={timeline}
                position={position}
                moments={moments}
                current={currentMoment}
                changes={loaded?.changes ?? []}
                audio={fullscreen || low ? null : audio}
                compact={fullscreen || low}
                channelsOpen={prefs.channelsOpen}
                onChannelsOpenChange={(channelsOpen) =>
                  prefs.set({ channelsOpen })
                }
                onSeek={seek}
              />
            </>
          )}
        </div>

        {loaded && (
          <ShareDialog
            open={sharing}
            onClose={() => setSharing(false)}
            container={fullscreen ? root.current : null}
            position={position ?? loaded.from}
            from={loaded.from}
            to={loaded.to}
          />
        )}
      </div>
    </DialogPortalContainerContext.Provider>
  );
};
