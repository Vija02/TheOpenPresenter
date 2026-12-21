import path from "node:path";
import { Worker } from "node:worker_threads";

export const renderPdfPages = (pdf: Uint8Array) =>
  new Promise<Uint8Array[]>((resolve, reject) => {
    const thread = new Worker(
      // .ts in tests
      path.join(__dirname, `renderThread${path.extname(__filename)}`),
      { workerData: { pdf } },
    );
    thread.once("message", (images: Uint8Array[]) => {
      resolve(images);
      thread.terminate();
    });
    thread.once("error", reject);
    thread.once("exit", (code) =>
      reject(new Error(`PDF render thread exited (${code})`)),
    );
  });
