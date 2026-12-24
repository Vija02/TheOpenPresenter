import { CategoryFragment, OrganizationType } from "@repo/graphql";
import {
  WEEKDAY_NAMES,
  Weekday,
  categoryEndsAt,
  describeCadence,
  fromDateValue,
  nextOccurrence,
  parseCadence,
} from "@repo/lib";

import { formatTimeLabel } from "./projectDate";

type ScheduleFields = Pick<
  CategoryFragment,
  "recurrence" | "recurrenceAnchor" | "startTime" | "durationMinutes"
>;

/** e.g. "Every Sunday at 10:30 AM" */
export const categoryScheduleLabel = (category: ScheduleFields) => {
  const cadence = parseCadence(category.recurrence);
  const time = category.startTime ? formatTimeLabel(category.startTime) : null;
  if (cadence) return describeCadence(cadence) + (time ? ` at ${time}` : "");
  if (category.recurrence) return "Custom schedule";
  return time ? `At ${time}` : null;
};

/** Name for "no category"; "Other" unless a real category already uses it */
export const noCategoryLabel = (categories: { name: string }[]) =>
  categories.some((c) => c.name.toLowerCase() === "other")
    ? "Uncategorized"
    : "Other";

export const categoryNextDate = (
  category: ScheduleFields,
  from?: Date,
): Date | null => {
  const cadence = parseCadence(category.recurrence);
  if (!cadence) return null;
  return nextOccurrence(cadence, {
    from,
    anchor: category.recurrenceAnchor
      ? fromDateValue(category.recurrenceAnchor)
      : null,
    endsAt: categoryEndsAt(category.startTime, category.durationMinutes),
  });
};

/** "10:00" plus 90 minutes -> "11:30" */
export const addMinutes = (time: string, minutes: number) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

export const describeAutoRecord = (
  leadMinutes: number,
  trailMinutes: number,
  // null or "": the projects' own times
  startTime: string | null,
  durationMinutes: number | null,
): { title: string; note?: string } => {
  if (!startTime) {
    return {
      title: "Will record each project at its own time",
      note: "Projects without a time aren't recorded.",
    };
  }
  // Without a length, an hour, as for showing on screens
  const end = addMinutes(startTime, (durationMinutes || 60) + trailMinutes);
  return {
    title: `Will record ${formatTimeLabel(addMinutes(startTime, -leadMinutes))} to ${formatTimeLabel(end)}`,
  };
};

export const formatLength = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h}h`, m > 0 && `${m}m`].filter(Boolean).join(" ");
};

const LENGTHS = [30, 45, 60, 75, 90, 120, 150, 180];

export const lengthOptions = (current?: number | null) =>
  [...new Set([...LENGTHS, ...(current ? [current] : [])])]
    .sort((a, b) => a - b)
    .map((minutes) => ({ label: formatLength(minutes), value: minutes }));

// What the org trigger names the first category of a church org
const CHURCH_DEFAULT_CATEGORY = "Sunday Morning";

/** Still as the org trigger made it, so it can be given a time */
export const isUntouchedDefault = (
  category: { name: string; recurrence?: string | null },
  organizationType: OrganizationType,
) =>
  organizationType === OrganizationType.Church &&
  category.name === CHURCH_DEFAULT_CATEGORY &&
  !category.recurrence;

/** e.g. "Sunday Morning" */
export const dayPartName = (day: Weekday, time: string) => {
  const hour = Number(time.slice(0, 2));
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  return `${WEEKDAY_NAMES[day]} ${part}`;
};
