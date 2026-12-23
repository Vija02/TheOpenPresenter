import { useEffect, useRef } from "react";

import type { Volume } from "../transport/useVolume";
import type { Camera } from "../useRecordingInputs";
import { steer } from "./steer";

const LEAD_MS = 10_000;

/** A picture off to the side only moves this often, to spare the computer */
const STILL_EVERY_S = 5;

/** A camera's video, kept in step with the replay */
export const CameraView = ({
  camera,
  position,
  playing,
  speed,
  live,
  sound,
  onSoundBlocked,
}: {
  camera: Camera;
  position: number | null;
  playing: boolean;
  speed: number;
  live: boolean;
  sound: Volume | null;
  onSoundBlocked: () => boolean;
}) => {
  const video = useRef<HTMLVideoElement>(null);
  const volume = sound?.volume;

  const current =
    position === null
      ? undefined
      : camera.parts.find((p) => p.start <= position && position < p.end);
  const upcoming =
    current || position === null
      ? undefined
      : camera.parts.find(
          (p) => p.start > position && p.start - position <= LEAD_MS,
        );
  const part = current ?? upcoming;

  useEffect(() => {
    if (video.current && volume !== undefined) video.current.volume = volume;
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
    if (playing && live) {
      // Mid-seek, where it is says nothing yet
      if (el.seeking) return;
      const { seek, rate } = steer(el.currentTime - expected, speed);
      if (seek) el.currentTime = expected;
      if (el.playbackRate !== rate) el.playbackRate = rate;
      if (el.paused) {
        el.play().catch((err: unknown) => {
          // Interrupted by a pause or seek: nothing to do
          if ((err as Error)?.name !== "NotAllowedError") return;
          // Sound needs a click first
          if (!onSoundBlocked()) return;
          el.muted = true;
          void el.play().catch(() => {});
        });
      }
    } else {
      el.playbackRate = speed;
      if (!el.paused) el.pause();
      // Another seek would drop this one before it's drawn
      if (playing && el.seeking) return;
      const slack = playing ? STILL_EVERY_S * speed : 0.05;
      if (Math.abs(el.currentTime - expected) > slack)
        el.currentTime = expected;
    }
  }, [part, current, position, playing, speed, live, onSoundBlocked]);

  if (!part) {
    if (position === null) return null;
    return (
      <p className="absolute inset-0 flex items-center justify-center p-3 text-center text-xs text-white/70">
        {camera.parts.length === 0 || camera.waiting
          ? "The video shows here once this camera has uploaded it."
          : position < camera.parts[0]!.start
            ? "This camera started recording a little later."
            : "This camera wasn't recording here."}
      </p>
    );
  }
  return (
    <video
      ref={video}
      key={part.url}
      src={part.url}
      muted={!sound || sound.muted}
      playsInline
      preload="auto"
      className="absolute inset-0 size-full object-contain"
    />
  );
};
