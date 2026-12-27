const CHANNELS = 2;
const SAMPLE_RATE = 48000;

const WORKLET = `
registerProcessor("collect", class extends AudioWorkletProcessor {
  size = 1024;
  reset() {
    this.samples = new Float32Array(this.size * ${CHANNELS});
    this.filled = 0;
  }
  constructor() {
    super();
    this.reset();
  }
  process([input]) {
    const length = input[0]?.length ?? 128;
    for (let c = 0; c < ${CHANNELS}; c++) {
      const channel = input[c] ?? input[0];
      if (channel) this.samples.set(channel, c * this.size + this.filled);
    }
    this.filled += length;
    if (this.filled >= this.size) {
      this.port.postMessage(this.samples, [this.samples.buffer]);
      this.reset();
    }
    return true;
  }
});`;

async function startNdiAudio(): Promise<void> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    // Can't be left out
    video: { width: 16, height: 16, frameRate: 1 },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  for (const track of stream.getVideoTracks()) track.stop();

  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const module = URL.createObjectURL(
    new Blob([WORKLET], { type: "text/javascript" }),
  );
  await context.audioWorklet.addModule(module);
  URL.revokeObjectURL(module);

  const collect = new AudioWorkletNode(context, "collect");
  collect.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    void window.theOpenPresenterDesktop?.invoke("ndi:audio", {
      samples: data,
      channels: CHANNELS,
      sampleRate: context.sampleRate,
    });
  };
  context.createMediaStreamSource(stream).connect(collect);
}

Object.assign(window, { startNdiAudio });

export {};
