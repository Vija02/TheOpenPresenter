import type { ReplayMoment } from "@repo/lib";

export type Moment = { at: number; end: number; title: string };

/** Anything shorter is someone clicking through to something else */
const FLICK_MS = 5_000;

type Shown = { at: number; end: number; title: string | null };

const join = (shown: Shown[]) =>
  shown.reduce<Shown[]>((joined, next) => {
    const last = joined.at(-1);
    if (last && last.title === next.title) last.end = next.end;
    else joined.push({ ...next });
    return joined;
  }, []);

const withoutFlicks = (shown: Shown[]) => {
  const kept: Shown[] = [];
  let startAt: number | null = null;
  for (const item of shown) {
    if (item.end - item.at < FLICK_MS) {
      const last = kept.at(-1);
      if (last) last.end = item.end;
      else startAt ??= item.at;
      continue;
    }
    kept.push({ ...item, at: startAt ?? item.at });
    startAt = null;
  }
  return kept;
};

export const toMoments = (
  all: ReplayMoment[],
  programId: string,
  to: number,
): Moment[] => {
  const changes = all.filter((m) => m.programId === programId);
  const shown = join(
    changes.map(({ at, title }, i) => ({
      at,
      title,
      end: changes[i + 1]?.at ?? to,
    })),
  );
  const settled = join(withoutFlicks(shown));
  const titled = (list: Shown[]) =>
    list.filter((m): m is Moment => m.title !== null);
  const moments = titled(settled);
  // A very short recording is all flicks
  return moments.length > 0 ? moments : titled(shown);
};

/** The one showing at `position`, or -1 */
export const momentAt = (moments: Moment[], position: number | null) =>
  position === null
    ? -1
    : moments.findIndex((m) => m.at <= position && position < m.end);
