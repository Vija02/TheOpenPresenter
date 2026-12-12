import { capture } from "@repo/backend-shared";
import { Task } from "graphile-worker";

const task: Task = async (payload) => {
  const { trackId } = payload as { trackId: string };
  await capture.getCapturePieceStore().deleteTrack(trackId);
};

module.exports = task;
