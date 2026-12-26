import { recording } from "@repo/backend-shared";
import { Task } from "graphile-worker";

const task: Task = async (_payload, { withPgClient, logger }) => {
  const queued = await withPgClient(recording.queuePastSessionGuesses);
  if (queued > 0)
    logger.info(`Checking ${queued} project(s) for past sessions`);
};

module.exports = task;
