/**
 * Receives an NDI source by name and prints what it got as JSON. Its own
 * process, so the NDI library never loads into the test runner.
 *
 *   node ndiReceive.mjs <grandiose dir> <source name>
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [grandioseDir, name] = process.argv.slice(2);
const ndi = await import(pathToFileURL(join(grandioseDir, "index.js")).href);

const FIND_MS = 20_000;
const WATCH_MS = 3000;

async function findSource() {
  const finder = await ndi.find({ showLocalSources: true });
  const deadline = Date.now() + FIND_MS;
  while (Date.now() < deadline) {
    const source = finder.sources().find((s) => s.name.includes(`(${name})`));
    if (source) return source;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No NDI source called ${name}`);
}

const receiver = await ndi.receive({
  source: await findSource(),
  colorFormat: ndi.COLOR_FORMAT_BGRX_BGRA,
});

let frame = null;
let frames = 0;
let since = 0;
const giveUp = Date.now() + FIND_MS;
while (Date.now() < giveUp && (!since || Date.now() - since < WATCH_MS)) {
  try {
    const next = await receiver.video(1000);
    // Studio takes a moment to speed up once it sees a receiver
    if (!since) {
      since = Date.now() + 1000;
    }
    if (Date.now() >= since) frames++;
    frame = next;
  } catch {
    // "Source change detected", or nothing yet
  }
}
if (!frame) throw new Error("No frames");

let peak = 0;
let sampleRate = 0;
const audioUntil = Date.now() + 1500;
while (Date.now() < audioUntil) {
  try {
    const { data, sampleRate: rate } = await receiver.audio(
      { audioFormat: ndi.AUDIO_FORMAT_INT_16_INTERLEAVED, referenceLevel: 0 },
      500,
    );
    sampleRate = rate;
    for (let i = 0; i + 1 < data.length; i += 2) {
      peak = Math.max(peak, Math.abs(data.readInt16LE(i)) / 32768);
    }
  } catch {
    // Nothing yet
  }
}

const pixel = (x, y) => {
  const at = y * frame.lineStrideBytes + x * 4;
  return [...frame.data.subarray(at, at + 4)];
};
console.log(
  JSON.stringify({
    width: frame.xres,
    height: frame.yres,
    fps: frames / (WATCH_MS / 1000),
    corner: pixel(100, 100),
    empty: pixel(100, 900),
    peak,
    sampleRate,
  }),
);
process.exit(0);
