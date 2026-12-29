import os from "node:os";
import { parentPort, workerData } from "node:worker_threads";

import { readTrackAudio } from "./trackAudio";

// On Linux this is only for this thread
if (process.platform === "linux") {
  os.setPriority(os.constants.priority.PRIORITY_LOW);
}

readTrackAudio(workerData.file).then((result) =>
  parentPort!.postMessage(result, [
    result.voice.buffer as ArrayBuffer,
    result.level.buffer as ArrayBuffer,
  ]),
);
