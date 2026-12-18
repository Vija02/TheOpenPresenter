export type AudioChannel = {
  /** From 1, as printed on the mixer. Two are a stereo pair */
  channels: number[];
  label: string;
  record: boolean;
};

/** Every channel of a device, keeping how it was set up before */
export const channelsFor = (
  count: number,
  saved: AudioChannel[] = [],
): AudioChannel[] => {
  const kept = saved.filter((c) => c.channels.every((n) => n <= count));
  const known = new Set(kept.flatMap((c) => c.channels));
  const added = Array.from({ length: count }, (_, i) => i + 1)
    .filter((n) => !known.has(n))
    .map((n) => ({ channels: [n], label: "", record: true }));
  return [...kept, ...added].sort((a, b) => a.channels[0]! - b.channels[0]!);
};

/** Mixers pair an odd channel with the next one */
export const canPair = (channels: AudioChannel[], index: number): boolean =>
  channels[index]?.channels.length === 1 &&
  channels[index].channels[0]! % 2 === 1 &&
  channels[index + 1]?.channels.length === 1;

export const pair = (
  channels: AudioChannel[],
  index: number,
): AudioChannel[] => {
  const [left, right] = [channels[index]!, channels[index + 1]!];
  const base = left.label.replace(/ L$/, "");
  return [
    ...channels.slice(0, index),
    {
      channels: [...left.channels, ...right.channels],
      label: right.label === `${base} R` ? base : left.label || right.label,
      record: left.record || right.record,
    },
    ...channels.slice(index + 2),
  ];
};

export const unpair = (
  channels: AudioChannel[],
  index: number,
): AudioChannel[] => {
  const { channels: numbers, label, record } = channels[index]!;
  return [
    ...channels.slice(0, index),
    ...numbers.map((n, side) => ({
      channels: [n],
      label: label && `${label} ${side === 0 ? "L" : "R"}`,
      record,
    })),
    ...channels.slice(index + 1),
  ];
};

export const recordedCount = (channels: AudioChannel[]): number =>
  channels.filter((c) => c.record).flatMap((c) => c.channels).length;

/** Where a level sits on a meter, from 0 to 1. The bottom is -60 dB */
export const meterPosition = (peak: number): number =>
  Math.min(1, Math.max(0, 1 + (20 * Math.log10(Math.max(peak, 1e-6))) / 60));
