export type AudioDevice = {
  id: string;
  name: string;
  /** How it's reached, eg. ASIO */
  system: string;
  channels: number;
  sampleRate: number;
};

export type AudioChannel = {
  /** From 1, as printed on the mixer. Two are a stereo pair */
  channels: number[];
  label: string;
  record: boolean;
};

export type AudioSetup = {
  deviceId: string;
  deviceName: string;
  /** Every channel of the device, also those that aren't recorded */
  channels: AudioChannel[];
};

const MAX_CHANNELS = 1024;

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && !!value.trim() && value.length <= max;

export const checkChannels = (input: unknown): AudioChannel[] | null => {
  if (
    !Array.isArray(input) ||
    input.length === 0 ||
    input.length > MAX_CHANNELS
  ) {
    return null;
  }
  const seen = new Set<number>();
  const channels: AudioChannel[] = [];
  for (const item of input as unknown[]) {
    const c = (item ?? {}) as Partial<AudioChannel>;
    if (
      !Array.isArray(c.channels) ||
      (c.channels.length !== 1 && c.channels.length !== 2) ||
      typeof c.label !== "string" ||
      typeof c.record !== "boolean"
    ) {
      return null;
    }
    for (const n of c.channels) {
      if (!Number.isInteger(n) || n < 1 || n > MAX_CHANNELS || seen.has(n)) {
        return null;
      }
      seen.add(n);
    }
    channels.push({
      channels: [...c.channels],
      label: c.label.trim().slice(0, 100),
      record: c.record,
    });
  }
  return channels;
};
