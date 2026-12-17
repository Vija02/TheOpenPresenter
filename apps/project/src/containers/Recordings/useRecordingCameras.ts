import { RecordingCamerasQuery, useRecordingCamerasQuery } from "@repo/graphql";
import { mediaDataPath } from "@repo/lib";
import { useEffect, useMemo } from "react";

type Track = NonNullable<
  RecordingCamerasQuery["captureTake"]
>["captureTracksByTakeId"]["nodes"][number];

/** One continuous video from a camera, placed on the recording's clock */
type Part = { start: number; end: number; url: string };
export type Camera = {
  id: string;
  label: string;
  parts: Part[];
  /** Recorded, but not uploaded and joined into a video yet */
  waiting: boolean;
};

const toCamera = (tracks: Track[]): Camera[] => {
  const bySource = new Map<string, Camera>();
  for (const track of tracks) {
    if (track.source?.kind === "audio") continue;
    const versions = track.captureTrackVersionsByTrackId.nodes;
    const version =
      versions.find((v) => v.isComplete) ??
      [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const camera: Camera = bySource.get(track.sourceId) ?? {
      id: track.sourceId,
      label: track.source?.label ?? "Camera",
      parts: [],
      waiting: false,
    };
    bySource.set(track.sourceId, camera);
    // Stopped before recording anything: there's no video to wait for
    if (track.pieceCount === 0) continue;
    if (!version?.isComplete) camera.waiting = true;
    if (!version?.media) continue;
    const start = new Date(track.startedAt).getTime();
    const end = track.durationMs
      ? start + Number(track.durationMs)
      : track.endedAt
        ? new Date(track.endedAt).getTime()
        : Infinity;
    camera.parts.push({
      start,
      end,
      url: mediaDataPath(version.media.mediaName),
    });
  }
  const cameras = [...bySource.values()];
  for (const camera of cameras) {
    camera.parts.sort((a, b) => a.start - b.start);
    // A part that never said when it ended stops where the next one starts
    camera.parts.forEach((part, i) => {
      const next = camera.parts[i + 1];
      if (next) part.end = Math.min(part.end, next.start);
    });
  }
  return cameras.sort((a, b) => a.label.localeCompare(b.label));
};

export const useRecordingCameras = (
  recordingId: string,
  inProgress: boolean,
) => {
  const [{ data }, refetch] = useRecordingCamerasQuery({
    variables: { id: recordingId },
  });
  const cameras = useMemo(
    () => toCamera(data?.captureTake?.captureTracksByTakeId.nodes ?? []),
    [data],
  );
  const waiting = cameras.some((c) => c.waiting);
  // Videos arrive as cameras upload, during the recording and after
  useEffect(() => {
    if (!inProgress && !waiting) return;
    const timer = setInterval(
      () => refetch({ requestPolicy: "network-only" }),
      30_000,
    );
    return () => clearInterval(timer);
  }, [inProgress, waiting, refetch]);
  return cameras;
};
