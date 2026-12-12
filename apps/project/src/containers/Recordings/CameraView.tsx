import { useEffect, useRef, useState } from "react";
import { MdVideocam, MdVolumeOff, MdVolumeUp } from "react-icons/md";

import type { Camera } from "./useRecordingCameras";

/** Further apart than this while playing, the video jumps to catch up */
const DRIFT_S = 0.75;
const LEAD_MS = 10_000;

const VOLUME_KEY = "top-camera-volume";
const savedVolume = () => {
  const value = Number(localStorage.getItem(VOLUME_KEY) ?? 1);
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
};

/** The camera, kept in step with the replay */
export const CameraView = ({
  cameras,
  position,
  playing,
  speed,
}: {
  cameras: Camera[];
  position: number | null;
  playing: boolean;
  speed: number;
}) => {
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(savedVolume);
  const video = useRef<HTMLVideoElement>(null);

  const camera = cameras.find((c) => c.id === cameraId) ?? cameras[0];
  const current =
    position === null
      ? undefined
      : camera?.parts.find((p) => p.start <= position && position < p.end);
  const upcoming =
    current || position === null
      ? undefined
      : camera?.parts.find(
          (p) => p.start > position && p.start - position <= LEAD_MS,
        );
  const part = current ?? upcoming;

  useEffect(() => {
    if (video.current) video.current.volume = volume;
    localStorage.setItem(VOLUME_KEY, String(volume));
  }, [volume, part]);

  useEffect(() => {
    const el = video.current;
    if (!el || !part || position === null) return;
    if (!current) {
      // Held on its first frame until the replay gets there
      if (!el.paused) el.pause();
      if (el.currentTime !== 0) el.currentTime = 0;
      return;
    }
    const expected = (position - part.start) / 1000;
    el.playbackRate = speed;
    if (playing) {
      if (Math.abs(el.currentTime - expected) > DRIFT_S * speed) {
        el.currentTime = expected;
      }
      if (el.paused) {
        el.play().catch((err: unknown) => {
          // Interrupted by a pause or seek: nothing to do
          if ((err as Error)?.name !== "NotAllowedError") return;
          // Sound needs a click first; play quietly until then
          el.muted = true;
          setMuted(true);
          void el.play().catch(() => {});
        });
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - expected) > 0.05) el.currentTime = expected;
    }
  }, [part, current, position, playing, speed]);

  if (!camera) return null;

  return (
    <section className="flex shrink-0 flex-col overflow-hidden rounded-sm border border-stroke bg-white">
      <div className="flex items-center gap-2 border-b border-stroke px-3 py-2 text-sm">
        <MdVideocam className="size-4 text-secondary" />
        {cameras.length > 1 ? (
          <select
            aria-label="Camera"
            className="h-7 rounded-sm border border-stroke px-1 text-xs"
            value={camera.id}
            onChange={(e) => setCameraId(e.target.value)}
          >
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="truncate font-medium">{camera.label}</span>
        )}
        <div className="group ml-auto flex items-center">
          <input
            type="range"
            aria-label="Camera volume"
            className="w-0 cursor-pointer opacity-0 accent-blue-500 transition-all duration-200 group-focus-within:mr-1 group-focus-within:w-24 group-focus-within:opacity-100 group-hover:mr-1 group-hover:w-24 group-hover:opacity-100"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setVolume(Number(e.target.value));
              setMuted(false);
            }}
          />
          <button
            type="button"
            className="cursor-pointer p-1 text-secondary hover:text-primary"
            title={muted ? "Turn sound on" : "Turn sound off"}
            aria-label="Camera sound"
            aria-pressed={!muted}
            onClick={() => setMuted((m) => !m)}
          >
            {muted || volume === 0 ? (
              <MdVolumeOff className="size-5" />
            ) : (
              <MdVolumeUp className="size-5" />
            )}
          </button>
        </div>
      </div>
      <div className="relative aspect-video w-full bg-black">
        {part ? (
          <video
            ref={video}
            key={part.url}
            src={part.url}
            muted={muted}
            playsInline
            preload="auto"
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white/70">
            {camera.parts.length === 0 || camera.waiting
              ? "The video shows here once this camera has uploaded it."
              : position !== null && position < camera.parts[0]!.start
                ? "This camera started recording a little later."
                : "This camera wasn't recording here."}
          </div>
        )}
      </div>
    </section>
  );
};
