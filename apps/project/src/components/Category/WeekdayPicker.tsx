import { WEEKDAYS_FROM_MONDAY, WEEKDAY_NAMES } from "@repo/lib";

/** Day circles, Monday first */
export const WeekdayPicker = ({
  value,
  onChange,
  multiple,
}: {
  value: number[];
  onChange: (value: number[]) => void;
  multiple: boolean;
}) => (
  <div className="flex gap-1.5" role="group" aria-label="Repeat on">
    {WEEKDAYS_FROM_MONDAY.map((day) => {
      const selected = value.includes(day);
      return (
        <button
          key={day}
          type="button"
          aria-label={WEEKDAY_NAMES[day]}
          aria-pressed={selected}
          className={
            "size-8 cursor-pointer rounded-full text-xs font-medium transition-colors " +
            (selected
              ? "bg-fill-default text-fill-default-fg"
              : "bg-surface-secondary text-secondary hover:bg-surface-secondary-hover")
          }
          onClick={() => {
            if (!multiple) return onChange([day]);
            onChange(
              selected ? value.filter((d) => d !== day) : [...value, day],
            );
          }}
        >
          {WEEKDAY_NAMES[day][0]}
        </button>
      );
    })}
  </div>
);
