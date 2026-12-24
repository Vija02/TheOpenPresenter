import * as React from "react";
import { Control, useWatch } from "react-hook-form";

import { Link } from "./link";
import { Select, SelectControl } from "./select";

const offsetOf = (timeZone: string) => {
  try {
    return (
      new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" })
        .formatToParts()
        .find((part) => part.type === "timeZoneName")?.value ?? ""
    );
  } catch {
    return "";
  }
};

/** "GMT+5:30" -> 330 */
const offsetMinutes = (offset: string) => {
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(offset);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "-" ? -minutes : minutes;
};

const labelOf = (timeZone: string, offset = offsetOf(timeZone)) => {
  const name = timeZone.replace(/_/g, " ");
  return offset ? `${name} (${offset})` : name;
};

const supportedTimeZones = () => {
  try {
    return (
      Intl as unknown as { supportedValuesOf: (key: string) => string[] }
    ).supportedValuesOf("timeZone");
  } catch {
    // Older browsers can't list them; the current one is still offered
    return [];
  }
};

/** Every zone the browser knows, plus `current` if it's missing, west to east */
export const timeZoneOptions = (current?: string) =>
  [...new Set([...supportedTimeZones(), "UTC", current])]
    .filter((zone): zone is string => !!zone)
    .map((zone) => {
      const offset = offsetOf(zone);
      return {
        value: zone,
        label: labelOf(zone, offset),
        minutes: offsetMinutes(offset),
      };
    })
    .sort((a, b) => a.minutes - b.minutes || a.label.localeCompare(b.label))
    .map(({ value, label }) => ({ value, label }));

type TimeZoneControlProps = Omit<
  React.ComponentProps<typeof SelectControl>,
  "options" | "control" | "isMulti"
> & { control: Control<any, any, any> };

export function TimeZoneControl({ control, ...props }: TimeZoneControlProps) {
  const value = useWatch({ control, name: props.name });
  const [options] = React.useState(() => timeZoneOptions(value));
  return (
    <SelectControl
      aria-label={props.label}
      {...props}
      control={control}
      options={options}
    />
  );
}

export type TimeZonePickerProps = {
  value?: string;
  onChange: (value: string) => void;
};

/** One line of text, with a "Change" link that opens the full list */
export function TimeZonePicker({ value, onChange }: TimeZonePickerProps) {
  const [editing, setEditing] = React.useState(false);
  const options = React.useMemo(
    () => (editing ? timeZoneOptions(value) : []),
    [editing, value],
  );

  if (editing) {
    return (
      <div className="w-full">
        <Select
          aria-label="Time zone"
          autoFocus
          openMenuOnFocus
          options={options}
          value={options.find((o) => o.value === value) ?? null}
          onChange={(option) => {
            if (option) onChange(option.value);
            setEditing(false);
          }}
          onMenuClose={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <p className="text-sm text-tertiary">
      Time zone: {value ? labelOf(value) : "not set"} ·{" "}
      <Link asChild>
        <button type="button" onClick={() => setEditing(true)}>
          Change
        </button>
      </Link>
    </p>
  );
}
