import { cloud } from "@repo/backend-shared";

export const isRecordingEnabled = cloud.isRecordingEnabled;

export const recordedProjects = new Set<string>();

/** Whether this instance records the project, so the cloud needn't */
export const isProjectRecorded = (projectId: string) =>
  recordedProjects.has(projectId);
