export const isRecordingEnabled = () =>
  process.env.PROJECT_RECORDING_ENABLED === "1" ||
  process.env.PROJECT_RECORDING_ENABLED === "true";

export const recordedProjects = new Set<string>();

/** Whether this instance records the project, so the cloud needn't */
export const isProjectRecorded = (projectId: string) =>
  recordedProjects.has(projectId);
