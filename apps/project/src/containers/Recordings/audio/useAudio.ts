import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AudioDevice, AudioTrack } from "../useRecordingInputs";
import { AudioPlayer } from "./audioPlayer";
import { type Choice, sameChoice } from "./mix";
import { type Channel, canPlayMultitrack } from "./multitrack";
import { useMixes } from "./useMixes";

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

export const partsNear = (track: AudioTrack, position: number) =>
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

export const useCanPlayAudio = () => {
  const [canPlay, setCanPlay] = useState(true);
  useEffect(() => {
    let gone = false;
    void canPlayMultitrack().then((ok) => !gone && setCanPlay(ok));
    return () => {
      gone = true;
    };
  }, []);
  return canPlay;
};

const usePlayer = (wanted: boolean) => {
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [failing, setFailing] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!wanted) return;
    let player: AudioPlayer | null = null;
    let gone = false;
    void canPlayMultitrack().then((ok) => {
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
  return { player, failing };
};

/** Plays an audio device's channels together, in step with the replay */
export const useAudio = ({
  recordingId,
  devices,
  device,
  heard,
  level,
  position,
  playing,
  speed,
}: {
  recordingId: string;
  devices: AudioDevice[];
  device: AudioDevice | undefined;
  heard: boolean;
  level: number;
  position: number | null;
  playing: boolean;
  speed: number;
}) => {
  const desk = useChoices((s) => s.choices);
  const setDesk = useChoices((s) => s.set);
  const mixes = useMixes(recordingId);
  const [soloed, setSoloed] = useState<ReadonlySet<string>>(new Set());
  const { player, failing } = usePlayer(heard);
  const [buffering, setBuffering] = useState(false);

  const deskKey = (owner: AudioDevice, track: AudioTrack) =>
    `${owner.label}|${track.id.split(":")[1]}`;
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

  const tracks = device?.tracks ?? [];
  // Only this desk's: a solo left on another desk mustn't silence this one
  const soloing = tracks.some((t) => soloed.has(t.id));
  const on = mixes.loaded
    ? tracks.filter((t) => (soloing ? soloed.has(t.id) : choiceOf(t).on))
    : [];
  const toggleSolo = (track: AudioTrack) =>
    setSoloed((ids) => {
      const next = new Set(ids);
      if (!next.delete(track.id)) next.add(track.id);
      return next;
    });

  useEffect(() => {
    player?.follow({
      position,
      playing,
      speed,
      channels: position === null ? [] : channelsNear(on, position),
      volumes: new Map(on.map((track) => [track.id, choiceOf(track).volume])),
      level,
    });
    setBuffering(player?.buffering ?? false);
  });

  return {
    device,
    heard,
    mixes,
    edited,
    channels: () => Object.fromEntries(choices),
    failing,
    buffering: heard && playing && (buffering || !mixes.loaded),
    on,
    soloed,
    toggleSolo,
    choiceOf,
    setChoice,
  };
};

export type Audio = ReturnType<typeof useAudio>;
