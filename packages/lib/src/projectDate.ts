// A project's target date is a calendar day, but it's stored as a timestamptz.
// We store the picked day as midnight UTC so it reads back as the same day
// whatever the viewer's time zone.

/** Picked day (local midnight) -> value to send as the project's targetDate */
export const toProjectDateValue = (date: Date): string =>
  new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  ).toISOString();

/** Stored targetDate -> local-midnight Date for that calendar day */
export const fromProjectDateValue = (value: string): Date => {
  const stored = new Date(value);
  const isUtcMidnight =
    stored.getUTCHours() === 0 &&
    stored.getUTCMinutes() === 0 &&
    stored.getUTCSeconds() === 0 &&
    stored.getUTCMilliseconds() === 0;

  // Older rows may hold midnight in the server's (or desktop's) local time
  // zone instead, which the viewer's local date gets closest to
  if (!isUtcMidnight) {
    return new Date(stored.getFullYear(), stored.getMonth(), stored.getDate());
  }
  return new Date(
    stored.getUTCFullYear(),
    stored.getUTCMonth(),
    stored.getUTCDate(),
  );
};

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Whether a stored targetDate is today, in the viewer's own calendar */
export const isProjectToday = (
  value: string | null | undefined,
  now = new Date(),
): boolean =>
  !!value &&
  fromProjectDateValue(value).getTime() === startOfDay(now).getTime();

const compareTimes = (a?: string | null, b?: string | null) =>
  a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? -1 : 1;

/** Projects dated today or later, soonest first, and the rest in their given order */
export const splitUpcomingProjects = <
  T extends { targetDate?: string | null; targetTime?: string | null },
>(
  projects: T[],
  now = new Date(),
): { upcoming: T[]; rest: T[] } => {
  const today = startOfDay(now).getTime();
  const upcoming: T[] = [];
  const rest: T[] = [];
  for (const p of projects) {
    if (p.targetDate && fromProjectDateValue(p.targetDate).getTime() >= today)
      upcoming.push(p);
    else rest.push(p);
  }
  upcoming.sort(
    (a, b) =>
      fromProjectDateValue(a.targetDate!).getTime() -
        fromProjectDateValue(b.targetDate!).getTime() ||
      // On the same day, timed ones first, earliest first
      compareTimes(a.targetTime, b.targetTime),
  );
  return { upcoming, rest };
};

export const comingSunday = (from = new Date()): Date => {
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  day.setDate(day.getDate() + ((7 - day.getDay()) % 7));
  return day;
};

// A project's time is separate (`target_time`): wall-clock time on that day,
// with no time zone, like a category's start time.

/** "HH:mm" from a time input -> value to send as targetTime, or null */
export const toProjectTimeValue = (time?: string | null): string | null =>
  time && /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : null;

/** Stored targetTime ("10:30:00") -> "10:30", or "" when there's none */
export const fromProjectTimeValue = (value?: string | null): string =>
  value ? value.slice(0, 5) : "";
