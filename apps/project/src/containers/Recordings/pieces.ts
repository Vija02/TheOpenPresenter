const PIECE_S = 1;
/** WebM rounds timestamps to the millisecond */
export const ROUNDING_S = 0.0011;

/** Decoded sound: `AudioBuffer`s don't exist in workers */
export type Piece = {
  channels: Float32Array<ArrayBuffer>[];
  sampleRate: number;
  /** Seconds into the file */
  timestamp: number;
};

const framesOf = (piece: Piece) => piece.channels[0]!.length;

export const durationOf = (piece: Piece) => framesOf(piece) / piece.sampleRate;

/** Puts timestamps rounded by the container back on the codec's frame grid */
export const frameGrid = (
  firstTimestamp: number,
  firstDuration: number,
  frame: number,
) => {
  const shift = Math.abs(firstTimestamp) < ROUNDING_S ? -firstTimestamp : 0;
  const phase = firstTimestamp + shift + firstDuration;
  return (timestamp: number) => {
    const t = timestamp + shift;
    const snapped = phase + Math.round((t - phase) / frame) * frame;
    return Math.abs(snapped - t) < ROUNDING_S ? snapped : t;
  };
};

const join = (pieces: Piece[]): Piece => {
  const first = pieces[0]!;
  if (pieces.length === 1) return first;
  const length = pieces.reduce((sum, piece) => sum + framesOf(piece), 0);
  const channels = first.channels.map((_, c) => {
    const whole = new Float32Array(length);
    let at = 0;
    for (const { channels } of pieces) {
      whole.set(channels[c]!, at);
      at += channels[c]!.length;
    }
    return whole;
  });
  return { ...first, channels };
};

/** Thousands of 20 ms pieces lag on phones. Starts small to play at once */
export async function* joined(
  pieces: AsyncIterable<Piece>,
): AsyncGenerator<Piece> {
  let held: Piece[] = [];
  let seconds = 0;
  let wanted = 0;
  for await (const piece of pieces) {
    held.push(piece);
    seconds += durationOf(piece);
    if (seconds < wanted) continue;
    yield join(held);
    wanted = Math.min(PIECE_S, seconds * 2);
    held = [];
    seconds = 0;
  }
  if (held.length > 0) yield join(held);
}
