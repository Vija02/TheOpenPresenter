const { nodeFileTrace } = require("@vercel/nft");
const fs = require("fs");
const path = require("path");

const workerTasks = fs.readdirSync("./backend/worker/dist/tasks");

const files = [
  "./backend/server/dist/index.js",
  "./backend/worker/dist/index.js",
  // Loaded as a worker thread, which tracing can't follow
  "./backend/worker/dist/pdf/renderThread.js",
  "./backend/worker/dist/transcription/voiceDetector.js",
  // Loaded by onnxruntime at runtime
  "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
  ...workerTasks.map((x) => path.join("./backend/worker/dist/tasks", x)),
  "./node_modules/graphile-worker/dist/cli.js",
  "./node_modules/graphile-migrate/dist/cli.js",
  // pino-pretty is loaded by pino's transport via a runtime string target
  "./node_modules/pino-pretty/index.js",
];

(async () => {
  try {
    const { fileList } = await nodeFileTrace(files, {
      ignore: (prop) =>
        !prop.startsWith("node_modules") || prop.includes("/@repo/"),
      // Node.js 22+ supports the "module-sync" export condition which takes
      // priority over "default" for require(). We need to include it here
      // so nft traces to the correct files (e.g., async-function/require.mjs)
      conditions: ["node", "module-sync"],
    });

    fs.mkdirSync("./nft_results", { recursive: true });
    fs.writeFileSync(
      "./nft_results/server.json",
      JSON.stringify(Array.from(fileList)),
    );
  } catch (e) {
    console.error(e);
  }
})();
