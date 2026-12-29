import { Task } from "graphile-worker";

import { canTranscribe, queueDetectVoice } from "../transcription/queue";

const task: Task = async (_payload, { withPgClient, logger }) => {
  if (!canTranscribe()) return;
  const queued = await withPgClient(queueDetectVoice);
  if (queued) logger.info(`Finding voices in ${queued} recording(s)`);
};

export default task;
