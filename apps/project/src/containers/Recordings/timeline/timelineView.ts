export type Range = { from: number; to: number };

const MIN_SPAN_MS = 10_000;
const STEPS_S = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

export const spanOf = ({ from, to }: Range) => Math.max(1, to - from);

export const percentIn = (range: Range, at: number) =>
  ((at - range.from) / spanOf(range)) * 100;

/** Moved, not shrunk, to stay inside `whole` */
const within = (whole: Range, from: number, span: number): Range => {
  const start = Math.max(whole.from, Math.min(from, whole.to - span));
  return { from: start, to: start + span };
};

/** `factor` above 1 zooms in, keeping `anchor` where it is */
export const zoom = (
  whole: Range,
  view: Range,
  factor: number,
  anchor: number,
): Range => {
  const all = spanOf(whole);
  const span = Math.min(
    all,
    Math.max(Math.min(MIN_SPAN_MS, all), spanOf(view) / factor),
  );
  const ratio = (anchor - view.from) / spanOf(view);
  return within(whole, anchor - ratio * span, span);
};

export const pan = (whole: Range, view: Range, by: number) =>
  within(whole, view.from + by, spanOf(view));

/** Turns the page to `at`, with a little of what came before */
export const pageTo = (whole: Range, view: Range, at: number) =>
  within(whole, at - spanOf(view) * 0.1, spanOf(view));

export const ticks = (whole: Range, view: Range, most: number) => {
  const seconds = spanOf(view) / 1000;
  const step =
    STEPS_S.find((s) => seconds / s <= Math.max(1, most)) ?? STEPS_S.at(-1)!;
  const first = Math.ceil((view.from - whole.from) / 1000 / step);
  const last = Math.floor((view.to - whole.from) / 1000 / step);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    const elapsed = (first + i) * step * 1000;
    return { at: whole.from + elapsed, elapsed };
  });
};
