import fs from "node:fs";
import path from "node:path";

/** Samples per frame, 32 ms: fixed by the model */
export const FRAME = 512;
const CONTEXT = 64;
const VOICE = 0.5;

/** From src/ in tests and from dist/ when built */
const MODEL = path.join(__dirname, "../../assets/silero_vad.onnx");

/** Says whether each frame has a voice. Frames must come in order. */
export const createVoiceDetector = async () => {
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(fs.readFileSync(MODEL));
  const rate = new ort.Tensor("int64", BigInt64Array.from([BigInt(16000)]), []);
  const input = new Float32Array(CONTEXT + FRAME);
  const blank = () =>
    new ort.Tensor("float32", new Float32Array(2 * 128), [2, 1, 128]);
  let state: InstanceType<typeof ort.Tensor> = blank();

  return {
    async hasVoice(frame: Int16Array) {
      input.copyWithin(0, FRAME);
      for (let i = 0; i < FRAME; i++) input[CONTEXT + i] = frame[i]! / 32768;
      const result = await session.run({
        input: new ort.Tensor("float32", input, [1, input.length]),
        state,
        sr: rate,
      });
      state = result.stateN!;
      return (result.output!.data as Float32Array)[0]! > VOICE;
    },
    /** After skipping some audio */
    reset() {
      input.fill(0);
      state = blank();
    },
  };
};
