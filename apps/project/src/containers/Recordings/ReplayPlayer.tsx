import { formatDuration } from "@repo/lib";
import { Button, Switch } from "@repo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MdCheck,
  MdForward10,
  MdFullscreen,
  MdFullscreenExit,
  MdKeyboard,
  MdLink,
  MdOpenInNew,
  MdReplay10,
  MdSkipNext,
  MdSkipPrevious,
} from "react-icons/md";
import { PiPauseFill, PiPlayFill } from "react-icons/pi";

import { VolumeControl } from "./VolumeControl";
import { KINDS, formatDateTime } from "./format";
import type { useReplay } from "./useReplay";
import { useVolume } from "./useVolume";

const SPEEDS = [1, 2, 4, 8, 16];

const SHORTCUTS: [string, string][] = [
  ["Space", "Play or pause"],
  ["← →", "Back or forward 10 seconds"],
  ["Shift ← →", "Previous or next change"],
  ["F", "Full screen"],
];
/** A change this close counts as where we are, not the next one */
const NEAR_MS = 500;
/** Each seek rebuilds the replay, so dragging seeks this often at most */
const DRAG_SEEK_MS = 150;

type Replay = ReturnType<typeof useReplay>;

const Timeline = ({
  replay,
  onSeek,
}: {
  replay: Replay;
  onSeek: (at: number) => void;
}) => {
  const bar = useRef<HTMLDivElement>(null);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const lastSeek = useRef(0);
  const { loaded, position } = replay;
  if (!loaded) return <div className="h-8" />;
  const span = Math.max(1, loaded.to - loaded.from);
  const percent = (at: number) => ((at - loaded.from) / span) * 100;
  const shown = dragAt ?? position ?? loaded.from;

  const atPointer = (clientX: number) => {
    const rect = bar.current!.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return loaded.from + ratio * span;
  };

  const drag = (clientX: number, final: boolean) => {
    const at = atPointer(clientX);
    setDragAt(final ? null : at);
    if (final || Date.now() - lastSeek.current >= DRAG_SEEK_MS) {
      lastSeek.current = Date.now();
      onSeek(at);
    }
  };

  return (
    <div
      ref={bar}
      className="relative h-8 cursor-pointer select-none touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e.clientX, false);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          drag(e.clientX, false);
        }
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          drag(e.clientX, true);
        }
      }}
      onPointerCancel={() => setDragAt(null)}
    >
      {loaded.changes.map((change, i) => (
        <span
          key={i}
          className="absolute top-0 h-3 w-[2px] rounded-sm"
          style={{
            left: `${percent(change.at)}%`,
            backgroundColor: KINDS[change.activities[0]!.kind].color,
          }}
          title={change.activities.map((a) => a.label).join(", ")}
        />
      ))}
      <div className="absolute inset-x-0 top-5 h-1 rounded-full bg-gray-200" />
      <div
        className="absolute left-0 top-5 h-1 rounded-full bg-blue-500"
        style={{ width: `${percent(shown)}%` }}
      />
      <div
        className="absolute top-[15px] size-3 -translate-x-1/2 rounded-full border-2 border-white bg-blue-500 shadow"
        style={{ left: `${percent(shown)}%` }}
      />
    </div>
  );
};

export const ReplayPlayer = ({
  replay,
  title,
  projectHref,
  outputId,
  onOutputChange,
  canSkip = true,
}: {
  replay: Replay;
  title: string;
  projectHref: string;
  outputId: string;
  onOutputChange: (outputId: string) => void;
  /** Off with camera video or audio: quiet on screen is when they matter */
  canSkip?: boolean;
}) => {
  const { frame, loaded, position, playing, error, send } = replay;
  const sound = useVolume("replay");

  useEffect(() => {
    if (!loaded) return;
    frame.current?.contentWindow?.postMessage(
      {
        type: "preview:setMuted",
        muted: sound.level === 0,
        volume: sound.level,
      },
      window.location.origin,
    );
  }, [frame, loaded, sound.level]);
  const container = useRef<HTMLDivElement>(null);
  const [speed, setSpeed] = useState(1);
  const [skipWanted, setSkipWanted] = useState(false);
  const skipInactivity = canSkip && skipWanted;
  const [fullscreen, setFullscreen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [copied, setCopied] = useState(false);
  const shortcuts = useRef<HTMLDivElement>(null);
  const shortcutsButton = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!showShortcuts) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !shortcuts.current?.contains(target) &&
        !shortcutsButton.current?.contains(target)
      ) {
        setShowShortcuts(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [showShortcuts]);

  const copyLink = () => {
    const url = new URL(window.location.href);
    if (position !== null)
      url.searchParams.set("t", String(Math.round(position)));
    void navigator.clipboard.writeText(url.toString()).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const seek = useCallback(
    (at: number) => send({ type: "replay:seek", at }),
    [send],
  );
  const play = useCallback(
    (rate = speed, skip = skipInactivity) =>
      send({ type: "replay:play", speed: rate, skipInactivity: skip }),
    [send, speed, skipInactivity],
  );
  // Camera video arrived mid-play: stop skipping, or the two drift apart
  useEffect(() => {
    if (canSkip || !skipWanted) return;
    setSkipWanted(false);
    if (playing) play(speed, false);
  }, [canSkip, skipWanted, playing, play, speed]);

  const toggle = useCallback(
    () => (playing ? send({ type: "replay:pause" }) : play()),
    [playing, play, send],
  );

  const neighbours = useMemo(() => {
    if (!loaded || position === null) return { previous: null, next: null };
    const previous = [...loaded.changes]
      .reverse()
      .find((c) => c.at < position - NEAR_MS);
    const next = loaded.changes.find((c) => c.at > position + NEAR_MS);
    return { previous: previous ?? null, next: next ?? null };
  }, [loaded, position]);

  const jump = useCallback(
    (by: number) => position !== null && seek(position + by),
    [position, seek],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void container.current?.requestFullscreen();
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      // A focused button or switch acts on Space itself
      if (e.key === " " && target?.closest("button, [role=switch]")) return;
      if (!loaded) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) {
          if (neighbours.previous) seek(neighbours.previous.at);
        } else jump(-10_000);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) {
          if (neighbours.next) seek(neighbours.next.at);
        } else jump(10_000);
      } else if (e.key === "f") {
        toggleFullscreen();
      } else if (e.key === "Escape") {
        setShowShortcuts(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jump, loaded, neighbours, seek, toggle, toggleFullscreen]);

  return (
    <div
      ref={container}
      className="relative flex min-h-0 flex-col rounded-sm border border-stroke bg-white"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-stroke px-3 py-2 text-sm">
        <span className="truncate font-medium">{title}</span>
        <a
          href={projectHref}
          target="_blank"
          rel="noreferrer"
          title="Open project"
          className="text-secondary hover:text-blue-600"
        >
          <MdOpenInNew className="size-4" />
        </a>
        <div className="ml-auto flex items-center gap-3">
          {loaded && loaded.outputs.length > 1 && (
            <select
              className="h-7 max-w-40 rounded-sm border border-stroke px-1 text-xs"
              title="Which screen to watch"
              value={replay.outputId ?? outputId}
              onChange={(e) => onOutputChange(e.target.value)}
            >
              {loaded.outputs.map((output) => (
                <option key={output.id} value={output.id}>
                  {output.name}
                </option>
              ))}
            </select>
          )}
          {canSkip && (
            <label className="flex items-center gap-2 text-xs">
              <Switch
                checked={skipInactivity}
                onCheckedChange={(value) => {
                  setSkipWanted(value);
                  if (playing) play(speed, value);
                }}
              />
              Skip quiet parts
            </label>
          )}
          <select
            className="h-7 rounded-sm border border-stroke px-1 text-xs"
            value={speed}
            onChange={(e) => {
              const next = Number(e.target.value);
              setSpeed(next);
              if (playing) play(next, skipInactivity);
            }}
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={`relative w-full bg-black ${fullscreen ? "flex-1" : "aspect-video"}`}
      >
        <iframe
          ref={frame}
          src={`${projectHref.replace("/app/", "/render/")}?replay=1&renderer=1`}
          className="absolute inset-0 h-full w-full border-0"
          allow="autoplay"
          title="Replay"
        />
        {/* Keeps focus, and so the shortcuts, on this page */}
        <div
          className="absolute inset-0 cursor-pointer"
          onClick={() => loaded && toggle()}
        />
        {error && (
          <p className="absolute inset-x-0 top-1/2 text-center text-white">
            {error}
          </p>
        )}
      </div>

      <div className="px-3 pt-2">
        <Timeline replay={replay} onSeek={seek} />
      </div>

      <div className="flex flex-wrap items-center gap-1 px-3 pb-2">
        <Button
          size="icon"
          variant="ghost"
          title="Previous change (Shift ←)"
          disabled={!neighbours.previous}
          onClick={() => neighbours.previous && seek(neighbours.previous.at)}
        >
          <MdSkipPrevious className="size-5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="Back 10 seconds (←)"
          disabled={!loaded}
          onClick={() => jump(-10_000)}
        >
          <MdReplay10 className="size-5" />
        </Button>
        <Button
          size="icon"
          title={playing ? "Pause (Space)" : "Play (Space)"}
          disabled={!loaded}
          onClick={toggle}
        >
          {playing ? <PiPauseFill /> : <PiPlayFill />}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="Forward 10 seconds (→)"
          disabled={!loaded}
          onClick={() => jump(10_000)}
        >
          <MdForward10 className="size-5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="Next change (Shift →)"
          disabled={!neighbours.next}
          onClick={() => neighbours.next && seek(neighbours.next.at)}
        >
          <MdSkipNext className="size-5" />
        </Button>
        <span className="ml-2 text-sm tabular-nums">
          {loaded && position !== null
            ? `${formatDuration(position - loaded.from)} / ${formatDuration(loaded.to - loaded.from)}`
            : "Loading…"}
        </span>
        <span className="ml-3 hidden text-xs text-secondary tabular-nums sm:inline">
          {position !== null && formatDateTime(position)}
        </span>
        {/* Together, so they wrap as one */}
        <div className="ml-auto flex items-center">
          <VolumeControl name="Replay" volume={sound} />
          <Button
            size="icon"
            variant="ghost"
            title={copied ? "Link copied" : "Copy link to this moment"}
            onClick={copyLink}
          >
            {copied ? (
              <MdCheck className="size-5 text-green-600" />
            ) : (
              <MdLink className="size-5" />
            )}
          </Button>
          <span ref={shortcutsButton} className="hidden md:inline-flex">
            <Button
              size="icon"
              variant="ghost"
              title="Keyboard shortcuts"
              onClick={() => setShowShortcuts((shown) => !shown)}
            >
              <MdKeyboard className="size-5" />
            </Button>
          </span>
          <Button
            size="icon"
            variant="ghost"
            title="Full screen (F)"
            onClick={toggleFullscreen}
          >
            {fullscreen ? (
              <MdFullscreenExit className="size-5" />
            ) : (
              <MdFullscreen className="size-5" />
            )}
          </Button>
        </div>
      </div>
      {showShortcuts && (
        <div
          ref={shortcuts}
          className="absolute bottom-14 right-3 z-10 w-64 rounded-sm border border-stroke bg-white p-3 text-sm shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium">Keyboard shortcuts</span>
            <button
              type="button"
              className="cursor-pointer text-secondary hover:text-primary"
              onClick={() => setShowShortcuts(false)}
            >
              ✕
            </button>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {SHORTCUTS.map(([keys, action]) => (
              <div key={keys} className="contents">
                <dt>
                  <kbd className="rounded-sm border border-stroke bg-gray-50 px-1.5 py-0.5 text-xs">
                    {keys}
                  </kbd>
                </dt>
                <dd className="text-secondary">{action}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {loaded?.truncated && (
        <p className="px-3 pb-2 text-xs text-secondary">
          This session is too long to replay in one go. It stops early.
        </p>
      )}
    </div>
  );
};
