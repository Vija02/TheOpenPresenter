import {
  SharedOrganizationFragment,
  useUpdateOrganizationMutation,
} from "@repo/graphql";
import { browserTimeZone } from "@repo/lib";
import { useEffect } from "react";

// Stops a failed save from repeating until the next page load
const tried = new Set<string>();

/**
 * Older organizations were all given UTC. Replace it with the owner's zone,
 * unless this browser has seen another one: then UTC was chosen.
 */
export const useFillTimeZone = (
  organization: SharedOrganizationFragment["organizationBySlug"] | undefined,
) => {
  const [, updateOrganization] = useUpdateOrganizationMutation();
  const { id, timeZone, currentUserIsOwner } = organization ?? {};

  useEffect(() => {
    if (!id || !currentUserIsOwner) return;

    const key = `top-time-zone-known-${id}`;
    try {
      if (timeZone !== "UTC") {
        localStorage.setItem(key, "1");
        return;
      }
      if (localStorage.getItem(key)) return;
    } catch {
      return;
    }

    const browserZone = browserTimeZone();
    if (!browserZone || browserZone === "UTC" || tried.has(id)) return;
    tried.add(id);
    updateOrganization({
      input: { id, patch: { timeZone: browserZone } },
    }).catch((e) => console.error("Couldn't save the time zone", e));
  }, [id, timeZone, currentUserIsOwner, updateOrganization]);
};
