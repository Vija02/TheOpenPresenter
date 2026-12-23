import { Switch } from "@repo/ui";
import { useEffect, useState } from "react";
import { MdGraphicEq } from "react-icons/md";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { MixMenu } from "./audio/MixMenu";
import { AudioPlayer } from "./audio/audioPlayer";
import { type Choice, sameChoice } from "./audio/mix";
import { type Channel, canPlayMultitrack } from "./audio/multitrack";
import { useMixes } from "./audio/useMixes";
import { Waveform } from "./timeline/Waveform";
import { VolumeControl } from "./transport/VolumeControl";
import { useVolume } from "./transport/useVolume";
import type { AudioDevice, AudioTrack } from "./useRecordingInputs";

const LEAD_MS = 10_000;
/** More than this many channels each download a file: start with the pairs */
const ALL_ON_UP_TO = 4;

/** Per desk: a recording with no saved mixes starts as the last one with this desk did */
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

const partsNear = (track: AudioTrack, position: number) =>
  track.parts.filter((p) => p.end > position && p.start - position <= LEAD_MS);

const channelsNear = (tracks: AudioTrack[], position: number): Channel[] =>
  tracks.flatMap((track) =>
    partsNear(track, position).map(({ url, start, end, rate }) => ({
      id: track.id,
      url,
      start,
      end,
      rate,
    })),
  );

const usePlayer = (wanted: boolean) => {
  const [supported, setSupported] = useState(true);
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [failing, setFailing] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!wanted) return;
    let player: AudioPlayer | null = null;
    let gone = false;
    void canPlayMultitrack().then((ok) => {
      setSupported(ok);
      if (!ok || gone) return;
      player = new AudioPlayer((id, error) => {
        if (error) console.warn(`Couldn't play ${id}`, error);
        setFailing((ids) => {
          if (ids.has(id) === !!error) return ids;
          const next = new Set(ids);
          if (error) next.add(id);
          else next.delete(id);
          return next;
        });
      });
      setPlayer(player);
    });
    return () => {
      gone = true;
      player?.dispose();
      setPlayer(null);
      setFailing(new Set());
    };
  }, [wanted]);
  return { player, supported, failing };
};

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
  recordingId,
  devices,
  position,
  playing,
  speed,
  from,
  to,
  onSeek,
}: {
  recordingId: string;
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
  const desk = useChoices((s) => s.choices);
  const setDesk = useChoices((s) => s.set);
  const mixes = useMixes(recordingId);
  const [soloed, setSoloed] = useState<ReadonlySet<string>>(new Set());
  const { player, supported, failing } = usePlayer(devices.length > 0);

  const device = devices.find((d) => d.id === deviceId) ?? devices[0];
  const deskKey = (owner: AudioDevice, track: AudioTrack) =>
    `${owner.label}|${track.id.split(":")[1]}`;
  /** What it is before changes made here */
  const savedChoice = (owner: AudioDevice, track: AudioTrack): Choice =>
    mixes.current?.mix.audio.channels[track.id] ??
    (mixes.mixes.length === 0 ? desk[deskKey(owner, track)] : undefined) ?? {
      on: onByDefault(owner, track),
      volume: 1,
    };
  const all = devices.flatMap((d) => d.tracks.map((t) => [d, t] as const));
  const choices = new Map(
    all.map(([d, t]) => [t.id, mixes.edits[t.id] ?? savedChoice(d, t)]),
  );
  const choiceOf = (track: AudioTrack) => choices.get(track.id)!;
  const setChoice = (track: AudioTrack, choice: Choice) => {
    mixes.edit(track.id, choice);
    setDesk(deskKey(device!, track), choice);
  };
  const edited = all.some(
    ([d, t]) =>
      mixes.edits[t.id] !== undefined &&
      !sameChoice(mixes.edits[t.id]!, savedChoice(d, t)),
  );
  const toSave = () => Object.fromEntries(choices);

  const tracks = device?.tracks ?? [];
  // Only this desk's: a solo left on another desk mustn't silence this one
  const soloing = tracks.some((t) => soloed.has(t.id));
  const on = mixes.loaded
    ? tracks.filter((t) => (soloing ? soloed.has(t.id) : choiceOf(t).on))
    : [];

  useEffect(() => {
    player?.follow({
      position,
      playing,
      speed,
      channels: position === null ? [] : channelsNear(on, position),
      volumes: new Map(on.map((track) => [track.id, choiceOf(track).volume])),
      level: sound.muted ? 0 : sound.level,
    });
  });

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
        <div className="ml-auto flex items-center gap-1">
          <MixMenu mixes={mixes} edited={edited} channels={toSave} />
          <VolumeControl name="Audio" volume={sound} opens="down" />
        </div>
      </div>
      {!supported && (
        <p className="border-b border-stroke px-3 py-2 text-xs text-red-600">
          This browser can&apos;t play these recordings. Update it, or use
          Chrome, Edge or Firefox.
        </p>
      )}
      <ul className="max-h-80 divide-y divide-stroke overflow-y-auto">
        {device.tracks.map((track) => {
          const choice = choiceOf(track);
          const isSoloed = soloed.has(track.id);
          const audible = on.includes(track);
          const near =
            position !== null && partsNear(track, position).length > 0;
          return (
            <li key={track.id} className="flex items-center gap-3 px-3 py-1.5">
              <Switch
                checked={choice.on}
                onCheckedChange={(on) => setChoice(track, { ...choice, on })}
                aria-label={`Play ${track.label}`}
              />
              <button
                type="button"
                aria-label={`Solo ${track.label}`}
                aria-pressed={isSoloed}
                title="Solo: hear only the soloed channels"
                className={`size-6 shrink-0 cursor-pointer rounded-sm border text-xs font-semibold ${isSoloed ? "border-amber-500 bg-amber-400 text-black" : "border-stroke text-secondary hover:bg-gray-100"}`}
                onClick={() =>
                  setSoloed((ids) => {
                    const next = new Set(ids);
                    if (isSoloed) next.delete(track.id);
                    else next.add(track.id);
                    return next;
                  })
                }
              >
                S
              </button>
              <div className="w-36 shrink-0">
                <p className="truncate text-sm">{track.label}</p>
                {audible && !near && (
                  <p className="text-xs text-secondary">
                    {statusText(track, position)}
                  </p>
                )}
                {audible && near && failing.has(track.id) && (
                  <p className="text-xs text-red-600">
                    Couldn&apos;t load, trying again
                  </p>
                )}
              </div>
              <Waveform
                parts={track.parts}
                from={from}
                to={to}
                position={position}
                dim={!audible}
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
                disabled={!choice.on && !isSoloed}
                onChange={(e) =>
                  setChoice(track, {
                    ...choice,
                    volume: Number(e.target.value),
                  })
                }
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
};
