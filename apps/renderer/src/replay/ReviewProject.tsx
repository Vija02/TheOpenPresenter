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

/** Loads a guessed session's project, which admins can't look up themselves */
export const ReviewProject = ({
  reviewId,
  children,
}: {
  reviewId: string;
  children: (projectOverride: ProjectOverride) => ReactNode;
}) => {
  const [projectOverride, setProjectOverride] =
    useState<ProjectOverride | null>(null);

  useEffect(() => {
    const load = async () => {
      const res = await fetch(reviewUrl(reviewId));
      if (!res.ok) throw res;
      const { session } = (await res.json()) as { session: ReviewSession };
      setProjectOverride({
        project: {
          id: session.projectId,
          name: session.projectName,
          isPublic: false,
          createdAt: session.startedAt,
          targetDate: null,
        },
        organizationId: session.organizationId,
        organizationType:
          Object.values(OrganizationType).find(
            (type) => type === session.organizationType,
          ) ?? null,
        experimentalFeaturesEnabled: session.experimentalFeaturesEnabled,
      });
    };
    load().catch(() => {
      const event: ReplayEvent = {
        type: "replay:error",
        message: "Couldn't load the session",
      };
      window.parent?.postMessage(event, window.location.origin);
    });
  }, [reviewId]);

  return projectOverride && children(projectOverride);
};
