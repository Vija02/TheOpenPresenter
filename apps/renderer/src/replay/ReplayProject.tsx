import { OrganizationType } from "@repo/graphql";
import type { ReplayEvent } from "@repo/lib";
import { type ProjectOverride } from "@repo/shared";
import { type ReactNode, useEffect, useState } from "react";

import { reviewUrl } from "./reviewUrl";

type ReviewSession = {
  projectId: string;
  projectName: string;
  organizationId: string;
  organizationType: string;
  experimentalFeaturesEnabled: boolean;
  startedAt: string;
};

type RecordedProject = {
  id: string;
  name: string;
  isPublic: boolean;
  createdAt: string;
  targetDate: string | null;
  organizationId: string;
  organizationType: string;
  experimentalFeaturesEnabled: boolean;
};

const toOrganizationType = (type: string) =>
  Object.values(OrganizationType).find((t) => t === type) ?? null;

const loadReview = async (reviewId: string): Promise<ProjectOverride> => {
  const res = await fetch(reviewUrl(reviewId));
  if (!res.ok) throw res;
  const { session } = (await res.json()) as { session: ReviewSession };
  return {
    project: {
      id: session.projectId,
      name: session.projectName,
      isPublic: false,
      createdAt: session.startedAt,
      targetDate: null,
    },
    organizationId: session.organizationId,
    organizationType: toOrganizationType(session.organizationType),
    experimentalFeaturesEnabled: session.experimentalFeaturesEnabled,
  };
};

const loadRecorded = async (
  orgSlug: string,
  projectSlug: string,
): Promise<ProjectOverride> => {
  const query = new URLSearchParams({ organizationSlug: orgSlug, projectSlug });
  const res = await fetch(`/projectRecording/project?${query}`);
  if (!res.ok) throw res;
  const { project } = (await res.json()) as { project: RecordedProject };
  return {
    project: {
      id: project.id,
      name: project.name,
      isPublic: project.isPublic,
      createdAt: project.createdAt,
      targetDate: project.targetDate,
    },
    organizationId: project.organizationId,
    organizationType: toOrganizationType(project.organizationType),
    experimentalFeaturesEnabled: project.experimentalFeaturesEnabled,
  };
};

/**
 * Loads the project from the recording routes, as GraphQL can't find it: a
 * member's project once deleted, or a guessed session's for an admin
 */
export const ReplayProject = ({
  orgSlug,
  projectSlug,
  reviewId,
  children,
}: {
  orgSlug: string;
  projectSlug: string;
  reviewId: string | null;
  children: (projectOverride: ProjectOverride) => ReactNode;
}) => {
  const [projectOverride, setProjectOverride] =
    useState<ProjectOverride | null>(null);

  useEffect(() => {
    const load = reviewId
      ? loadReview(reviewId)
      : loadRecorded(orgSlug, projectSlug);
    load.then(setProjectOverride).catch(() => {
      const event: ReplayEvent = {
        type: "replay:error",
        message: reviewId
          ? "Couldn't load the session"
          : "Couldn't load the recording",
      };
      window.parent?.postMessage(event, window.location.origin);
    });
  }, [orgSlug, projectSlug, reviewId]);

  return projectOverride && children(projectOverride);
};
