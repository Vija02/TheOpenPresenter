// Local recording only: sync runs either way
export const isRecordingEnabled = () =>
  process.env.PROJECT_RECORDING_ENABLED === "1" ||
  process.env.PROJECT_RECORDING_ENABLED === "true";
