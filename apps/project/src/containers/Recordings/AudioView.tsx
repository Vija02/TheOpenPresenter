import { Switch } from "@repo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { MdGraphicEq } from "react-icons/md";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { VolumeControl } from "./VolumeControl";
import { Waveform } from "./Waveform";
import type { AudioDevice, AudioTrack, Part } from "./useRecordingInputs";
import { useVolume } from "./useVolume";

/** Further from the replay than this, the channels jump to catch up */
const DRIFT_S = 0.3;
/** Further apart than this, mics of one desk sound hollow */
const APART_S = 0.04;
const LEAD_MS = 10_000;
/** Time for every channel to load the spot it starts from; doubles when short */
const START_AHEAD_MS = 1000;
const MAX_AHEAD_MS = 16_000;
const READY_MS = 5000;
/** More than this many channels each download a file: start with the pairs */
const ALL_ON_UP_TO = 4;

type Choice = { on: boolean; volume: number };

/** What's on, and how loud, per channel: the same desk is set up the same next time */
const useChoices = create<{
  choices: Record<string, Choice>;
  set: (id: string, choice: Choice) => void;
}>()(
  persist(
    (set) => ({
      choices: {},
      set: (id, choice) =>
        set((state) => ({ choices: { ...state.choices, [id]: choice } })),
    }),
    { name: "top-recording-audio" },
  ),
);

const onByDefault = (device: AudioDevice, track: AudioTrack) => {
  if (device.tracks.length <= ALL_ON_UP_TO) return true;
  const pairs = device.tracks.filter((t) => t.id.includes("+"));
  return pairs.length > 0 ? pairs.includes(track) : device.tracks[0] === track;
};

const partNear = (track: AudioTrack, position: number) => {
  const current = track.parts.find(
    (p) => p.start <= position && position < p.end,
  );
  const upcoming = current
    ? undefined
    : track.parts.find(
        (p) => p.start > position && p.start - position <= LEAD_MS,
      );
  return { current, part: current ?? upcoming };
};

const expectedAt = (part: Part, position: number) =>
  ((position - part.start) / 1000) * part.rate;

const ready = (el: HTMLAudioElement) =>
  el.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !el.seeking
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        // Or one removed mid-wait would hold up the rest for good
        const timer = setTimeout(() => done(), READY_MS);
        const done = () => {
          clearTimeout(timer);
          el.removeEventListener("canplay", done);
          el.removeEventListener("seeked", done);
          el.removeEventListener("error", done);
          resolve();
        };
        el.addEventListener("canplay", done);
        el.addEventListener("seeked", done);
        el.addEventListener("error", done);
      });

const statusText = (track: AudioTrack, position: number | null) => {
  if (track.parts.length === 0 || track.waiting) {
    return "Plays once its computer has uploaded it";
  }
  if (position !== null && position < track.parts[0]!.start) {
    return "Started a little later";
  }
  return "Wasn't recording here";
};

/** An audio device's channels, played together in step with the replay */
export const AudioView = ({
  devices,
  position,
  playing,
  speed,
  from,
  to,
  onSeek,
}: {
  devices: AudioDevice[];
  position: number | null;
  playing: boolean;
  speed: number;
  /** The replay's start and end */
  from: number;
  to: number;
  onSeek: (at: number) => void;
}) => {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const sound = useVolume("audio");
  const { setMuted } = sound;
  const choices = useChoices((s) => s.choices);
  const setChoice = useChoices((s) => s.set);
  const elements = useRef(new Map<string, HTMLAudioElement>());
  /** Bumped by anything that should cancel a sync in progress */
  const generation = useRef(0);
  const syncing = useRef(false);
  const ahead = useRef(START_AHEAD_MS);
  const positionRef = useRef(position);
  positionRef.current = position;

  const device = devices.find((d) => d.id === deviceId) ?? devices[0];
  const choiceKey = (track: AudioTrack) =>
    `${device?.label}|${track.id.split(":")[1]}`;
  const choiceOf = (track: AudioTrack): Choice =>
    choices[choiceKey(track)] ?? {
      on: device ? onByDefault(device, track) : false,
      volume: 1,
    };
  const playable = (device?.tracks ?? [])
    .filter((track) => choiceOf(track).on)
    .map((track) => ({
      track,
      ...(position === null ? {} : partNear(track, position)),
    }));

  const register = useCallback(
    (id: string) => (el: HTMLAudioElement | null) => {
      if (el) elements.current.set(id, el);
      else elements.current.delete(id);
    },
    [],
  );

  // Volumes
  useEffect(() => {
    for (const { track } of playable) {
      const el = elements.current.get(track.id);
      if (el) el.volume = sound.level * choiceOf(track).volume;
    }
  });

  // Keeps the channels with the replay, and with each other
  useEffect(() => {
    if (position === null) return;
    const live = playable.flatMap(({ track, current, part }) => {
      const el = elements.current.get(track.id);
      // One that can't load mustn't keep restarting the rest
      if (!el || !part || el.error) return [];
      // Held at the start until the replay gets there
      if (!current) {
        if (!el.paused) el.pause();
        if (el.currentTime !== 0) el.currentTime = 0;
        return [];
      }
      return [{ el, part }];
    });
    if (live.length === 0) return;
    for (const { el } of live) el.playbackRate = speed;

    if (!playing) {
      generation.current++;
      syncing.current = false;
      for (const { el, part } of live) {
        if (!el.paused) el.pause();
        const expected = expectedAt(part, position);
        if (Math.abs(el.currentTime - expected) > 0.05) {
          el.currentTime = expected;
        }
      }
      return;
    }
    if (syncing.current) return;

    const offsets = live.map(
      ({ el, part }) => el.currentTime - expectedAt(part, position),
    );
    const off = offsets.some((o) => Math.abs(o) > DRIFT_S * speed);
    const apart = offsets.some((o) => Math.abs(o - offsets[0]!) > APART_S);
    const stopped = live.some(({ el }) => el.paused);
    if (!off && !apart && !stopped) return;

    // Seek all a little ahead, wait for all, then start all as the replay
    // gets there: seeking again after the wait would undo the waiting
    const token = ++generation.current;
    syncing.current = true;
    const target = position + ahead.current * speed;
    for (const { el, part } of live) {
      el.pause();
      el.currentTime = expectedAt(part, target);
    }
    void Promise.all(live.map(({ el }) => ready(el))).then(async () => {
      if (generation.current !== token) return;
      const now = positionRef.current ?? position;
      // Too slow to load: the next update tries again, further ahead
      if (now > target) {
        ahead.current = Math.min(ahead.current * 2, MAX_AHEAD_MS);
        syncing.current = false;
        return;
      }
      ahead.current = START_AHEAD_MS;
      await new Promise((r) => setTimeout(r, (target - now) / speed));
      if (generation.current !== token) return;
      syncing.current = false;
      for (const { el } of live) {
        el.play().catch((err: unknown) => {
          // Interrupted by a pause or seek: the next update starts it again
          if ((err as Error)?.name !== "NotAllowedError") return;
          // Sound needs a click first; play quietly until then
          for (const { el: other } of live) other.muted = true;
          setMuted(true);
          void el.play().catch(() => {});
        });
      }
    });
  });

  useEffect(() => {
    for (const el of elements.current.values()) el.muted = sound.muted;
  }, [sound.muted]);

  if (!device) return null;

  return (
    <section className="flex shrink-0 flex-col overflow-hidden rounded-sm border border-stroke bg-white">
      <div className="flex items-center gap-2 border-b border-stroke px-3 py-2 text-sm">
        <MdGraphicEq className="size-4 text-secondary" />
        {devices.length > 1 ? (
          <select
            aria-label="Audio device"
            className="h-7 rounded-sm border border-stroke px-1 text-xs"
            value={device.id}
            onChange={(e) => setDeviceId(e.target.value)}
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="truncate font-medium">{device.label}</span>
        )}
        <VolumeControl
          name="Audio"
          volume={sound}
          opens="down"
          className="ml-auto"
        />
      </div>
      <ul className="max-h-80 divide-y divide-stroke overflow-y-auto">
        {device.tracks.map((track) => {
          const choice = choiceOf(track);
          const near =
            position === null ? undefined : partNear(track, position);
          return (
            <li key={track.id} className="flex items-center gap-3 px-3 py-1.5">
              <Switch
                checked={choice.on}
                onCheckedChange={(on) =>
                  setChoice(choiceKey(track), { ...choice, on })
                }
                aria-label={`Play ${track.label}`}
              />
              <div className="w-36 shrink-0">
                <p className="truncate text-sm">{track.label}</p>
                {choice.on && !near?.part && (
                  <p className="text-xs text-secondary">
                    {statusText(track, position)}
                  </p>
                )}
              </div>
              <Waveform
                parts={track.parts}
                from={from}
                to={to}
                position={position}
                dim={!choice.on}
                onSeek={onSeek}
              />
              <input
                type="range"
                aria-label={`${track.label} volume`}
                className="w-24 cursor-pointer accent-blue-500"
                min={0}
                max={1}
                step={0.05}
                value={choice.volume}
                disabled={!choice.on}
                onChange={(e) =>
                  setChoice(choiceKey(track), {
                    ...choice,
                    volume: Number(e.target.value),
                  })
                }
              />
            </li>
          );
        })}
      </ul>
      {playable.map(
        ({ track, part }) =>
          part && (
            <audio
              key={`${track.id}|${part.url}`}
              ref={register(track.id)}
              src={part.url}
              muted={sound.muted}
              preload="auto"
            />
          ),
      )}
    </section>
  );
};
