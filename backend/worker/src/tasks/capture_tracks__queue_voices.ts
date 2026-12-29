import { Task } from "graphile-worker";

import {
  canTranscribe,
  queueDetectVoice,
  retryTranscriptions,
} from "../transcription/queue";

const task: Task = async (_payload, { withPgClient, logger }) => {
  if (!canTranscribe()) return;
  const queued = await withPgClient(queueDetectVoice);
  if (queued) logger.info(`Finding voices in ${queued} recording(s)`);
  const retried = await withPgClient(retryTranscriptions);
  if (retried) logger.info(`Transcribing ${retried} track(s) again`);
};

export default task;
