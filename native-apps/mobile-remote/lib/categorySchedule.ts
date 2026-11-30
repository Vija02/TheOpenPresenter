// Same rules as packages/lib/src/categorySchedule.ts, just what creating a
// project needs

type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type WeekOfMonth = 1 | 2 | 3 | 4 | -1;

type Cadence =
  | { kind: "weekly"; interval: number; weekdays: Weekday[] }
  | { kind: "monthly"; interval: number; week: WeekOfMonth; weekday: Weekday };

export type CategorySchedule = {
  recurrence: string | null;
  recurrenceAnchor: string | null;
  startTime: string | null;
  durationMinutes: number | null;
};

const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

function parseCadence(rrule: string | null): Cadence | null {
  if (!rrule) return null;
  const parts = new Map(
    rrule
      .replace(/^RRULE:/, "")
      .split(";")
      .map((p) => p.split("=") as [string, string]),
  );
  const freq = parts.get("FREQ");
  const byDay = (parts.get("BYDAY") ?? "").split(",");
  const interval = Number(parts.get("INTERVAL") ?? "1");
  const known = new Set(["FREQ", "BYDAY", "INTERVAL"]);
  if ([...parts.keys()].some((k) => !known.has(k))) return null;
  if (!Number.isInteger(interval) || interval < 1) return null;

  const matches = byDay.map((d) =>
    /^(-1|[1-4])?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d),
  );
  if (matches.some((m) => !m)) return null;
  const days = matches.map(
    (m) => DAY_CODES.indexOf(m![2] as (typeof DAY_CODES)[number]) as Weekday,
  );

  if (freq === "WEEKLY" && matches.every((m) => !m![1])) {
    if (new Set(days).size !== days.length) return null;
    return { kind: "weekly", interval, weekdays: days };
  }
  if (freq === "MONTHLY" && matches.length === 1 && matches[0]![1]) {
    return {
      kind: "monthly",
      interval,
      week: Number(matches[0]![1]) as WeekOfMonth,
      weekday: days[0]!,
    };
  }
  return null;
}

const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

const startOfDay = (d: Date) => addDays(d, 0);

const daysBetween = (a: Date, b: Date) =>
  Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86_400_000,
  );

// Weeks start on Monday, as in RRULE's default WKST
const startOfWeek = (d: Date) =>
  addDays(startOfDay(d), -((d.getDay() + 6) % 7));

const mod = (n: number, m: number) => ((n % m) + m) % m;

const nthWeekdayOfMonth = (
  year: number,
  month: number,
  week: WeekOfMonth,
  weekday: Weekday,
) => {
  if (week === -1) {
    const last = new Date(year, month + 1, 0);
    return addDays(last, -((last.getDay() - weekday + 7) % 7));
  }
  const first = new Date(year, month, 1);
  return addDays(first, ((weekday - first.getDay() + 7) % 7) + (week - 1) * 7);
};

const periodOf = (cadence: Cadence, day: Date) =>
  cadence.kind === "weekly"
    ? Math.round(daysBetween(new Date(2000, 0, 3), startOfWeek(day)) / 7)
    : day.getFullYear() * 12 + day.getMonth();

function* everyMatch(cadence: Cadence, start: Date) {
  if (cadence.kind === "weekly") {
    if (cadence.weekdays.length === 0) return;
    for (let day = start; ; day = addDays(day, 1)) {
      if (cadence.weekdays.includes(day.getDay() as Weekday)) yield day;
    }
  }
  for (let m = 0; ; m++) {
    const day = nthWeekdayOfMonth(
      start.getFullYear(),
      start.getMonth() + m,
      cadence.week,
      cadence.weekday,
    );
    if (day >= start) yield day;
  }
}

/** "2026-11-15" -> local midnight */
const fromDateValue = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};

/** Minutes after midnight when it's over; null without a time and length */
const endsAt = (category: CategorySchedule) => {
  const [h, m] = (category.startTime ?? "").split(":").map(Number);
  if (!category.startTime || !Number.isFinite(h) || !Number.isFinite(m)) {
    return null;
  }
  if (category.durationMinutes == null) return null;
  return h! * 60 + m! + category.durationMinutes;
};

/** The category's next day (local midnight), skipping today once it's over */
export function categoryNextDate(
  category: CategorySchedule,
  from = new Date(),
): Date | null {
  const cadence = parseCadence(category.recurrence);
  if (!cadence) return null;
  const anchor = category.recurrenceAnchor
    ? fromDateValue(category.recurrenceAnchor)
    : null;
  let phase: number | null = anchor ? periodOf(cadence, anchor) : null;
  const end = endsAt(category);
  const start =
    end != null && from.getHours() * 60 + from.getMinutes() >= end
      ? addDays(from, 1)
      : startOfDay(from);
  for (const day of everyMatch(cadence, start)) {
    phase ??= periodOf(cadence, day);
    if (mod(periodOf(cadence, day) - phase, cadence.interval) === 0) {
      return day;
    }
  }
  return null;
}
