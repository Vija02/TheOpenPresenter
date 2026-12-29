export const PEAKS_PER_SECOND = 50;
const FLOOR_DB = 60;

/** Loudest sample per bucket, across channels, in dB: 0 = -60 dBFS, 255 = 0 dBFS */
export const peaksOf = async (
  pcm: AsyncIterable<Buffer>,
  channels: number,
  sampleRate: number,
) => {
  const bucket = Math.round(sampleRate / PEAKS_PER_SECOND) * channels;
  const out: number[] = [];
  let peak = 0;
  let count = 0;
  let carry: Buffer | null = null;
  const flush = () => {
    const db = 20 * Math.log10(Math.max(peak, 1) / 32768);
    out.push(Math.round(255 * Math.max(0, 1 + db / FLOOR_DB)));
    peak = 0;
    count = 0;
  };
  for await (let chunk of pcm) {
    if (carry) {
      chunk = Buffer.concat([carry, chunk]);
      carry = null;
    }
    const usable = chunk.length - (chunk.length % 2);
    if (usable < chunk.length) carry = chunk.subarray(usable);
    for (let i = 0; i < usable; i += 2) {
      const v = Math.abs(chunk.readInt16LE(i));
      if (v > peak) peak = v;
      if (++count === bucket) flush();
    }
  }
  if (count > 0) flush();
  return Buffer.from(out);
};

/** The loudest of them, in dBFS */
export const loudestDb = (peaks: Buffer) =>
  (peaks.reduce((max, peak) => Math.max(max, peak), 0) / 255 - 1) * FLOOR_DB;

export const queuePeaks = (
  client: { query: (text: string, values: unknown[]) => Promise<unknown> },
  versionId: string,
) =>
  client.query(
    `select graphile_worker.add_job(
       'capture_track_versions__peaks', json_build_object('versionId', $1::text),
       job_key := 'capture_peaks:' || $1::text, max_attempts := 3
     )`,
    [versionId],
  );
