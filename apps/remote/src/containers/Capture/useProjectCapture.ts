import {
  CaptureCameraFragment,
  CaptureTakeFragment,
  ProjectCaptureQuery,
  useProjectCaptureQuery,
  useProjectCaptureUpdatedSubscription,
} from "@repo/graphql";
import { useCallback, useEffect, useMemo, useRef } from "react";

type Project = NonNullable<ProjectCaptureQuery["project"]>;
export type CaptureTakeRow = CaptureTakeFragment;
export type CaptureCameraRow = CaptureCameraFragment;

export const takeEnd = (take: CaptureTakeRow) =>
  take.stoppedAt ?? take.stopsAt ?? null;

export const isRecording = (take: CaptureTakeRow, now: number) => {
  if (take.cancelledAt || new Date(take.startedAt).getTime() > now) {
    return false;
  }
  const end = takeEnd(take);
  return end === null || new Date(end).getTime() > now;
};

export type ProjectCapture = {
  takes: CaptureTakeRow[];
  cameras: CaptureCameraRow[];
  audioSources: CaptureCameraRow[];
  scheduled: CaptureTakeRow[];
  autoSkipped: boolean;
  auto: { startsAt: string; stopsAt: string } | null;
  recordingCategory: {
    name: string;
    leadMinutes: number;
    trailMinutes: number;
  } | null;
  /** The last fetch failed, so the lists may be out of date */
  stale: boolean;
  refetch: () => void;
};

export const useProjectCapture = (
  projectId: string | null,
  enabled: boolean,
): ProjectCapture => {
  const active = enabled && !!projectId;
  const [result, refetchQuery] = useProjectCaptureQuery({
    variables: { projectId: projectId ?? "" },
    pause: !active,
    requestPolicy: "cache-and-network",
  });
  const [{ data: updates }] = useProjectCaptureUpdatedSubscription(
    { variables: { projectId: projectId ?? "" }, pause: !active },
    (count: number = 0) => count + 1,
  );

  const refetch = useCallback(
    () => refetchQuery({ requestPolicy: "network-only" }),
    [refetchQuery],
  );

  // Changes can come in bursts; one fetch per burst is enough
  useEffect(() => {
    if (updates == null || updates === 0) return;
    const timer = setTimeout(refetch, 400);
    return () => clearTimeout(timer);
  }, [updates, refetch]);

  // In case the subscription misses something
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refetch, 30_000);
    return () => clearInterval(timer);
  }, [active, refetch]);

  // A failed fetch clears the data; offline we still want the last known state
  const lastProject = useRef<{ projectId: string; project: Project } | null>(
    null,
  );
  if (result.data?.project && projectId) {
    lastProject.current = { projectId, project: result.data.project };
  }
  const project =
    result.data?.project ??
    (lastProject.current?.projectId === projectId
      ? lastProject.current.project
      : null);

  const takes = useMemo(
    () => project?.startedCaptureTakes.nodes ?? [],
    [project],
  );

  return {
    takes,
    cameras: project?.cameras.nodes ?? [],
    audioSources: project?.audioSources.nodes ?? [],
    scheduled: project?.plannedCaptureTakes.nodes ?? [],
    autoSkipped: !!project?.autoCaptureSkipped,
    auto:
      project?.autoCaptureStartsAt && project.autoCaptureStopsAt
        ? {
            startsAt: project.autoCaptureStartsAt,
            stopsAt: project.autoCaptureStopsAt,
          }
        : null,
    recordingCategory: project?.category?.captureAutoRecord
      ? {
          name: project.category.name,
          leadMinutes: project.category.captureLeadMinutes,
          trailMinutes: project.category.captureTrailMinutes,
        }
      : null,
    stale: !!result.error,
    refetch,
  };
};
