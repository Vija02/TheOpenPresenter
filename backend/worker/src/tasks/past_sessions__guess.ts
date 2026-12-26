import { recording } from "@repo/backend-shared";
import { Task } from "graphile-worker";

interface Payload {
  projectId: string;
}

const task: Task = async (inPayload, { withPgClient }) => {
  const { projectId } = inPayload as Payload;
  await withPgClient((client) =>
    recording.guessPastSessions(client, projectId),
  );
};

module.exports = task;
