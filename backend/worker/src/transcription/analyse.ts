import path from "node:path";
import { Worker } from "node:worker_threads";

import type { TrackAudio } from "./trackAudio";

/** Detecting voices blocks, so it runs off the worker's main thread */
export const analyseTrack = (file: string) =>
  new Promise<TrackAudio>((resolve, reject) => {
    const thread = new Worker(path.join(__dirname, "analyseThread.js"), {
      workerData: { file },
    });
    thread.once("message", (result: TrackAudio) => {
      resolve(result);
      thread.terminate();
    });
    thread.once("error", reject);
    thread.once("exit", (code) =>
      reject(new Error(`Voice detection thread exited (${code})`)),
    );
  });
