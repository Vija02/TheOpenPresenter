import { RecordingCamerasQuery, useRecordingCamerasQuery } from "@repo/graphql";
import { mediaDataPath } from "@repo/lib";
import { useEffect, useMemo, useRef, useState } from "react";

type Track = NonNullable<
  RecordingCamerasQuery["captureTake"]
>["captureTracksByTakeId"]["nodes"][number];

/** One continuous file, placed on the recording's clock */
export type Part = {
  start: number;
  end: number;
  url: string;
  /** Seconds of the file per second of the recording: audio clocks run a little fast or slow */
  rate: number;
  /** Audio's waveform, made a little after the file */
  peaksUrl?: string;
  /** No waveform yet, but one may still come */
  peaksSoon: boolean;
};

/** A waveform takes seconds; one this late isn't coming */
const PEAKS_WITHIN_MS = 30 * 60_000;
export type Camera = {
  id: string;
  label: string;
  parts: Part[];
  /** Recorded, but not uploaded and joined into a file yet */
  waiting: boolean;
};
/** A channel, or a stereo pair, of an audio device */
export type AudioTrack = Camera;
export type AudioDevice = {
  id: string;
  label: string;
  tracks: AudioTrack[];
};

type Version = Track["captureTrackVersionsByTrackId"]["nodes"][number];

let opusPlays: boolean | undefined;
/** Opus in WebM, which older Safari can't play */
const playsOpus = () =>
  (opusPlays ??=
    typeof document !== "undefined" &&
    document.createElement("audio").canPlayType('audio/webm; codecs="opus"') !==
      "");

type Choose = { opus: boolean; kept?: Map<string, string> };

const toPart = (track: Track, version: Version, choose: Choose): Part => {
  const start = new Date(track.startedAt).getTime();
  const ended = track.endedAt ? new Date(track.endedAt).getTime() : null;
  const end = track.durationMs
    ? start + Number(track.durationMs)
    : (ended ?? Infinity);
  const seconds =
    track.frameCount != null && track.sampleRate != null
      ? Number(track.frameCount) / track.sampleRate
      : null;
  const rate =
    seconds !== null && ended !== null && ended > start
      ? seconds / ((ended - start) / 1000)
      : 1;
  return {
    start,
    end,
    url: urlOf(version, choose),
    peaksUrl: version.peaksMedia
      ? mediaDataPath(version.peaksMedia.mediaName)
      : undefined,
    peaksSoon:
      !version.peaksMedia &&
      Date.now() - new Date(version.createdAt).getTime() < PEAKS_WITHIN_MS,
    // Anything further off is a bad end time, not a slow clock
    rate: Math.abs(rate - 1) < 0.01 ? rate : 1,
  };
};

const urlOf = (version: Version, { opus, kept }: Choose) => {
  const media = opus && version.opusMedia ? version.opusMedia : version.media!;
  // Switching a playing channel's file would interrupt it
  const url = kept?.get(version.id) ?? mediaDataPath(media.mediaName);
  kept?.set(version.id, url);
  return url;
};

/** Adds the track's file, if it has one, to the camera or channel it's part of */
const add = (into: Camera, track: Track, choose: Choose) => {
  // Stopped before recording anything: there's nothing to wait for
  if (track.pieceCount === 0) return;
  const versions = track.captureTrackVersionsByTrackId.nodes;
  const version =
    versions.find((v) => v.isComplete) ??
    [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!version?.isComplete) into.waiting = true;
  if (version?.media) into.parts.push(toPart(track, version, choose));
};

const finish = <T extends { label: string; parts: Part[] }>(items: T[]) => {
  for (const item of items) {
    item.parts.sort((a, b) => a.start - b.start);
    // A part that never said when it ended stops where the next one starts
    item.parts.forEach((part, i) => {
      const next = item.parts[i + 1];
      if (next) part.end = Math.min(part.end, next.start);
    });
  }
  return items;
};

const channelKey = (channels: (number | null)[] | null | undefined) =>
  (channels ?? []).join("+");

export const toInputs = (
  tracks: Track[],
  choose: Choose = { opus: playsOpus() },
) => {
  const cameras = new Map<string, Camera>();
  const devices = new Map<string, AudioDevice>();
  const channels = new Map<string, AudioTrack>();
  for (const track of tracks) {
    if (track.source?.kind === "audio") {
      const device: AudioDevice = devices.get(track.sourceId) ?? {
        id: track.sourceId,
        label: track.source.label,
        tracks: [],
      };
      devices.set(track.sourceId, device);
      const key = channelKey(track.channels);
      const id = `${track.sourceId}:${key}`;
      let channel = channels.get(id);
      if (!channel) {
        channel = {
          id,
          label: track.label || `Channel ${key}`,
          parts: [],
          waiting: false,
        };
        channels.set(id, channel);
        device.tracks.push(channel);
      }
      add(channel, track, choose);
    } else {
      const camera = cameras.get(track.sourceId) ?? {
        id: track.sourceId,
        label: track.source?.label ?? "Camera",
        parts: [],
        waiting: false,
      };
      cameras.set(track.sourceId, camera);
      add(camera, track, choose);
    }
  }
  const firstChannel = (t: AudioTrack) =>
    Number(t.id.split(":")[1]!.split("+")[0]);
  return {
    cameras: finish([...cameras.values()]).sort((a, b) =>
      a.label.localeCompare(b.label),
    ),
    audio: [...devices.values()]
      .map((device) => ({
        ...device,
        tracks: finish(device.tracks).sort(
          (a, b) => firstChannel(a) - firstChannel(b),
        ),
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
};

export const useRecordingInputs = (
  recordingId: string,
  inProgress: boolean,
) => {
  const [{ data: latest, error }, refetch] = useRecordingCamerasQuery({
    variables: { id: recordingId },
  });
  const [data, setData] = useState(latest);
  if (latest && latest !== data) setData(latest);
  const kept = useRef(new Map<string, string>());
  const inputs = useMemo(
    () =>
      toInputs(data?.captureTake?.captureTracksByTakeId.nodes ?? [], {
        opus: playsOpus(),
        kept: kept.current,
      }),
    [data],
  );
  const waiting =
    inputs.cameras.some((c) => c.waiting) ||
    inputs.audio.some((d) =>
      d.tracks.some((t) => t.waiting || t.parts.some((p) => p.peaksSoon)),
    );
  // Files arrive as they upload, during the recording and after
  useEffect(() => {
    if (!inProgress && !waiting && !error) return;
    const timer = setInterval(
      () => refetch({ requestPolicy: "network-only" }),
      30_000,
    );
    return () => clearInterval(timer);
  }, [inProgress, waiting, error, refetch]);
  return { ...inputs, ready: !!data };
};
