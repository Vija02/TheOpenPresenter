import { getSyncState } from "./cloudDocumentBridge/registry";

/** Whether each connected organization's live sync reaches the cloud. */
const organizations = new Map<string, boolean>();

export const setCloudReachable = (
  organizationId: string,
  reachable: boolean | null,
) => {
  if (reachable === null) organizations.delete(organizationId);
  else organizations.set(organizationId, reachable);
};

/** Null when there is no telling, e.g. no cloud connection. */
export const isCloudReachable = (
  organizationId: string,
  projectId: string,
): boolean | null => {
  // The project's bridge notices a lost connection soonest
  const bridge = getSyncState(projectId)?.status;
  if (bridge && bridge !== "unauthorized") return bridge === "connected";
  return organizations.get(organizationId) ?? null;
};
