declare module "signalsmith-stretch" {
  export type StretchNode = AudioWorkletNode & {
    schedule: (change: {
      output?: number;
      active?: boolean;
      semitones?: number;
    }) => Promise<unknown>;
    start: (when?: number) => Promise<unknown>;
    stop: (when?: number) => Promise<unknown>;
    latency: () => Promise<number>;
  };
  const SignalsmithStretch: {
    (
      context: BaseAudioContext,
      options?: AudioWorkletNodeOptions,
    ): Promise<StretchNode>;
    moduleUrl?: string;
  };
  export default SignalsmithStretch;
}
