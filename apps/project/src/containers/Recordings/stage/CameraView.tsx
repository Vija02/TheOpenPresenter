import { useEffect, useRef, useState } from "react";
import { MdVideocam } from "react-icons/md";

import { VolumeControl } from "../transport/VolumeControl";
import { useVolume } from "../transport/useVolume";
import type { Camera } from "../useRecordingInputs";
import { steer } from "./steer";

const LEAD_MS = 10_000;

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
  const sound = useVolume("camera");
  const { setMuted } = sound;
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
    if (video.current) video.current.volume = sound.volume;
  }, [sound.volume, part]);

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
    if (playing) {
      // Mid-seek, where it is says nothing yet
      if (el.seeking) return;
      const { seek, rate } = steer(el.currentTime - expected, speed);
      if (seek) el.currentTime = expected;
      if (el.playbackRate !== rate) el.playbackRate = rate;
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
      el.playbackRate = speed;
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - expected) > 0.05) el.currentTime = expected;
    }
  }, [part, current, position, playing, speed, setMuted]);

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
        <VolumeControl
          name="Camera"
          volume={sound}
          opens="down"
          className="ml-auto"
        />
      </div>
      <div className="relative aspect-video w-full bg-black">
        {part ? (
          <video
            ref={video}
            key={part.url}
            src={part.url}
            muted={sound.muted}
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
