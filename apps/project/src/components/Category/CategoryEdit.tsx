import { formatTimeLabel } from "@/lib/projectDate";
import { zodResolver } from "@hookform/resolvers/zod";
import { CategoryFragment } from "@repo/graphql";
import {
  CategoryCadence,
  WEEKDAY_NAMES,
  WEEK_OF_MONTH_NAMES,
  WeekOfMonth,
  Weekday,
  categoryEndsAt,
  describeCadence,
  extractError,
  formatCadence,
  formatCategoryTime,
  fromDateValue,
  nextOccurrence,
  nextOccurrences,
  nextPeriodStarts,
  parseCadence,
  projectTitle,
  toDateValue,
} from "@repo/lib";
import {
  Alert,
  Button,
  CheckboxControl,
  DialogTitle,
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  InputControl,
  NumberInput,
  PopConfirm,
  Select,
  SelectControl,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TimeInputControl,
} from "@repo/ui";
import { format } from "date-fns";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { FaDesktop, FaRegCalendarCheck, FaVideo } from "react-icons/fa";
import { CombinedError } from "urql";
import { z } from "zod";

import "./CategoryEdit.css";
import { WeekdayPicker } from "./WeekdayPicker";

export type CategoryValues = {
  name: string;
  showInFilter: boolean;
  isDefault: boolean;
  recurrence: string | null;
  recurrenceAnchor: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  autoCreateProjects: boolean;
  templateProjectId: string | null;
  autoPresent: boolean;
  autoPresentScreenIds: string[];
  autoPresentLeadMinutes: number;
  captureAutoRecord: boolean;
  captureLeadMinutes: number;
  captureTrailMinutes: number;
};

export type TemplateProjectOption = {
  id: string;
  name: string;
  createdAt: string;
  targetDate?: string | null;
  category?: { id: string } | null;
};

export type CategoryEditPropTypes = {
  initialCategory?: Partial<CategoryFragment>;
  projects: TemplateProjectOption[];
  screens: { id: string; name: string }[];
  /** Recording is an experimental feature */
  recordingEnabled?: boolean;
  onCreate: (category: CategoryValues) => Promise<any>;
  onCancel: () => void;
  onDelete?: () => void;
  error: CombinedError | null;
  title: string;
  /** Names of the org's other categories, for numbering unnamed ones */
  takenNames?: string[];
  submitText?: string;
};

const BLANK = "blank";

const formSchema = z
  .object({
    name: z.string(),
    showInFilter: z.boolean(),
    isDefault: z.boolean(),
    repeats: z.boolean(),
    advanced: z.boolean(),
    unit: z.enum(["week", "month", "custom"]),
    interval: z.number({ error: "Enter a number" }).int().min(1).max(99),
    weekdays: z.array(z.number()),
    week: z.number(),
    monthWeekday: z.number(),
    anchor: z.string().nullable(),
    startTime: z.string(),
    durationMinutes: z.number().nullable(),
    autoCreateProjects: z.boolean(),
    templateProjectId: z.string(),
    autoPresent: z.boolean(),
    autoPresentScreenIds: z.array(z.string()),
    autoPresentLeadMinutes: z.number(),
    captureAutoRecord: z.boolean(),
    captureLeadMinutes: z.number(),
    captureTrailMinutes: z.number(),
  })
  .refine((v) => !v.repeats || v.unit !== "week" || v.weekdays.length > 0, {
    message: "Pick at least one day",
    path: ["weekdays"],
  });
type FormInputs = z.infer<typeof formSchema>;

type Section = "general" | "schedule" | "template" | "automation";
const SECTIONS: {
  value: Section;
  label: string;
  fields: (keyof FormInputs)[];
}[] = [
  {
    value: "general",
    label: "General",
    fields: ["name", "showInFilter", "isDefault"],
  },
  {
    value: "schedule",
    label: "Schedule",
    fields: [
      "repeats",
      "advanced",
      "unit",
      "interval",
      "weekdays",
      "week",
      "monthWeekday",
      "anchor",
      "startTime",
      "durationMinutes",
    ],
  },
  { value: "template", label: "Template", fields: ["templateProjectId"] },
  {
    value: "automation",
    label: "Automation",
    fields: [
      "autoCreateProjects",
      "autoPresent",
      "autoPresentScreenIds",
      "autoPresentLeadMinutes",
      "captureAutoRecord",
      "captureLeadMinutes",
      "captureTrailMinutes",
    ],
  },
];

const SCHEDULE_OPTIONS = [
  { label: "Doesn't repeat", value: "none" },
  ...([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((d) => ({
    label: `Every ${WEEKDAY_NAMES[d]}`,
    value: `day:${d}`,
  })),
  { label: "Custom…", value: "custom" },
];

const UNNAMED = "Unnamed category";
const unnamedCategory = (taken: string[]) => {
  let name = UNNAMED;
  for (let i = 2; taken.includes(name); i++) name = `${UNNAMED} ${i}`;
  return name;
};

const DURATIONS = [30, 45, 60, 75, 90, 120, 150, 180];
/** "10:00" plus 90 minutes -> "11:30" */
const addMinutes = (time: string, minutes: number) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

const formatDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h}h`, m > 0 && `${m}m`].filter(Boolean).join(" ");
};
const LEAD_OPTIONS = [0, 15, 30, 45, 60, 90, 120].map((m) => ({
  label: m === 0 ? "When it starts" : `${formatDuration(m)} before it starts`,
  value: m,
}));

const RECORD_LEAD_OPTIONS = [0, 5, 10, 15, 30, 60].map((m) => ({
  label: m === 0 ? "When it starts" : `${formatDuration(m)} before`,
  value: m,
}));

const RECORD_TRAIL_OPTIONS = [0, 15, 30, 60, 90, 120].map((m) => ({
  label: m === 0 ? "When it ends" : `${formatDuration(m)} after`,
  value: m,
}));

const describeAutoPresent = (
  leadMinutes: number,
  // null: the projects' own times; "": none, so the whole day
  startTime: string | null,
) => {
  if (startTime === null) {
    return leadMinutes === 0
      ? "Will switch when each project starts"
      : `Will switch ${formatDuration(leadMinutes)} before each project starts`;
  }
  const [h = 0, m = 0] = (startTime || "00:00").split(":").map(Number);
  const at = formatTimeLabel(addMinutes(startTime || "00:00", -leadMinutes));
  return h * 60 + m < leadMinutes
    ? `Will switch at ${at} the day before`
    : `Will switch at ${at}`;
};

const describeAutoRecord = (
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

const RecordSummary = ({ title, note }: { title: string; note?: string }) => (
  <div className="stack-col items-stretch gap-0.5 min-w-0">
    <p className="text-sm font-semibold">{title}</p>
    {note && <p className="text-sm text-secondary">{note}</p>}
  </div>
);

const toCadence = (v: FormInputs): CategoryCadence | null => {
  if (!v.repeats) return null;
  const interval =
    Number.isInteger(v.interval) && v.interval > 0 ? v.interval : 1;
  if (v.unit === "week" && v.weekdays.length > 0) {
    return { kind: "weekly", interval, weekdays: v.weekdays as Weekday[] };
  }
  if (v.unit === "month") {
    return {
      kind: "monthly",
      interval,
      week: v.week as WeekOfMonth,
      weekday: v.monthWeekday as Weekday,
    };
  }
  return null;
};

const toFormInputs = (category: Partial<CategoryFragment>): FormInputs => {
  const cadence = parseCadence(category.recurrence);
  // New categories start as every Sunday at 10:00
  const repeats = category.id ? !!category.recurrence : true;
  const simple =
    cadence?.kind === "weekly" &&
    cadence.interval === 1 &&
    cadence.weekdays.length === 1;
  return {
    name: category.name ?? "",
    showInFilter: category.showInFilter ?? true,
    isDefault: category.isDefault ?? false,
    repeats,
    advanced: !!category.recurrence && !simple,
    unit: cadence
      ? cadence.kind === "weekly"
        ? "week"
        : "month"
      : category.recurrence
        ? "custom"
        : "week",
    interval: cadence?.interval ?? 1,
    weekdays: cadence?.kind === "weekly" ? cadence.weekdays : [0],
    week: cadence?.kind === "monthly" ? cadence.week : 1,
    monthWeekday: cadence?.kind === "monthly" ? cadence.weekday : 0,
    anchor: category.recurrenceAnchor ?? null,
    startTime: category.startTime
      ? formatCategoryTime(category.startTime)
      : category.id
        ? ""
        : "10:00",
    durationMinutes: category.durationMinutes ?? null,
    autoCreateProjects: category.autoCreateProjects ?? false,
    templateProjectId: category.templateProjectId ?? BLANK,
    autoPresent: category.autoPresent ?? false,
    autoPresentScreenIds: (category.autoPresentScreenIds ?? []).filter(
      (id): id is string => !!id,
    ),
    autoPresentLeadMinutes: category.autoPresentLeadMinutes ?? 30,
    captureAutoRecord: category.captureAutoRecord ?? false,
    captureLeadMinutes: category.captureLeadMinutes ?? 15,
    captureTrailMinutes: category.captureTrailMinutes ?? 30,
  };
};

export function CategoryEdit({
  initialCategory = {},
  projects,
  screens,
  recordingEnabled = false,
  onCreate,
  onCancel,
  onDelete,
  error,
  title,
  takenNames = [],
  submitText = "Create",
}: CategoryEditPropTypes) {
  const form = useForm<FormInputs>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormInputs(initialCategory),
  });
  const values = useWatch({ control: form.control }) as FormInputs;
  const cadence = toCadence(values);
  const cadenceKey = cadence ? formatCadence(cadence) : null;

  // Skip today once today's occurrence is over, as the preview does
  const endsAt = categoryEndsAt(values.startTime, values.durationMinutes);
  const anchorOptions = useMemo(() => {
    if (!cadence || cadence.interval < 2) return [];
    return nextPeriodStarts(cadence, undefined, endsAt).map((d) => ({
      value: toDateValue(d),
      label: format(d, "EEE d MMM yyyy"),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadenceKey, endsAt]);

  const anchor = useMemo(() => {
    if (!cadence || anchorOptions.length === 0) return null;
    if (!values.anchor) return anchorOptions[0]!.value;
    // Keep a saved anchor's phase, shown as its next occurrence
    const next = nextOccurrence(cadence, {
      anchor: fromDateValue(values.anchor),
      endsAt,
    });
    const value = next ? toDateValue(next) : null;
    return anchorOptions.some((o) => o.value === value)
      ? value
      : anchorOptions[0]!.value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorOptions, values.anchor, cadenceKey, endsAt]);

  // The same weeks keep the saved date, so saving isn't a schedule change
  const savedAnchor = initialCategory.recurrenceAnchor;
  const anchorToSave = useMemo(() => {
    if (!cadence || !anchor || !savedAnchor) return anchor;
    const next = nextOccurrence(cadence, {
      anchor: fromDateValue(savedAnchor),
      endsAt,
    });
    return next && toDateValue(next) === anchor ? savedAnchor : anchor;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, savedAnchor, cadenceKey, endsAt]);

  useEffect(() => {
    if (values.unit !== "custom" && anchor !== values.anchor) {
      form.setValue("anchor", anchor);
    }
  }, [anchor, values.anchor, values.unit, form]);

  const preview = useMemo(
    () =>
      cadence
        ? nextOccurrences(cadence, {
            anchor: anchor ? fromDateValue(anchor) : null,
            count: 3,
            endsAt,
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cadenceKey, anchor, endsAt],
  );

  const projectOptions = useMemo(() => {
    const own = projects.filter(
      (p) => initialCategory.id && p.category?.id === initialCategory.id,
    );
    const rest = projects.filter((p) => !own.includes(p));
    // The current one may be older than the projects we loaded
    const current = initialCategory.templateProject;
    if (current && !projects.some((p) => p.id === current.id)) {
      own.unshift(current);
    }
    return [
      { label: "Blank project", value: BLANK },
      ...[...own, ...rest].map((p) => ({
        label: projectTitle(p),
        value: p.id,
      })),
    ];
  }, [projects, initialCategory.id, initialCategory.templateProject]);

  const handleCreate = useCallback(
    async (v: FormInputs) => {
      const c = toCadence(v);
      const custom = v.repeats && v.unit === "custom";
      const screenIds = v.autoPresentScreenIds.filter((id) =>
        screens.some((screen) => screen.id === id),
      );
      await onCreate({
        name: v.name.trim() || unnamedCategory(takenNames),
        showInFilter: v.showInFilter,
        isDefault: v.isDefault,
        recurrence: custom
          ? (initialCategory.recurrence ?? null)
          : c
            ? formatCadence(c)
            : null,
        recurrenceAnchor: custom ? v.anchor : anchorToSave,
        startTime: v.repeats && v.startTime ? v.startTime : null,
        durationMinutes: v.repeats ? v.durationMinutes : null,
        autoCreateProjects: v.repeats && v.autoCreateProjects,
        templateProjectId:
          v.templateProjectId === BLANK ? null : v.templateProjectId,
        autoPresent: v.autoPresent && screenIds.length > 0,
        autoPresentScreenIds: screenIds,
        autoPresentLeadMinutes: v.autoPresentLeadMinutes,
        captureAutoRecord: v.captureAutoRecord,
        captureLeadMinutes: v.captureLeadMinutes,
        captureTrailMinutes: v.captureTrailMinutes,
      });
    },
    [onCreate, anchorToSave, initialCategory.recurrence, takenNames, screens],
  );

  // Creating walks through the sections one step at a time
  const steps = !initialCategory.id;
  const [section, setSection] = useState<Section | "delete">("general");
  const [reached, setReached] = useState(0);

  // On phones the tabs scroll, so keep the current one in view (e.g. after Next)
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    navRef.current
      ?.querySelector('[data-state="active"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [section]);
  const index = SECTIONS.findIndex((s) => s.value === section);
  const isLast = index === SECTIONS.length - 1;

  const goNext = async () => {
    if (!(await form.trigger(SECTIONS[index]!.fields))) return;
    setSection(SECTIONS[index + 1]!.value);
    setReached((r) => Math.max(r, index + 1));
  };

  const onSubmit = (e: FormEvent) => {
    if (steps && !isLast) {
      e.preventDefault();
      void goNext();
      return;
    }
    return form.handleSubmit(handleCreate, (errors) => {
      const withError = SECTIONS.find((s) => s.fields.some((f) => f in errors));
      if (withError) setSection(withError.value);
    })(e);
  };

  const schedule = !values.repeats
    ? "none"
    : values.advanced
      ? "custom"
      : `day:${values.weekdays[0] ?? 0}`;
  const pickSchedule = (value: string) => {
    const opts = { shouldDirty: true };
    form.setValue("repeats", value !== "none", opts);
    form.setValue("advanced", value === "custom", opts);
    // It can't create projects without one
    if (value === "none") form.setValue("autoCreateProjects", false, opts);
    if (value.startsWith("day:")) {
      form.setValue("unit", "week", opts);
      form.setValue("interval", 1, opts);
      form.setValue("weekdays", [Number(value.slice(4))], opts);
    }
  };

  const plural = values.interval > 1 ? "s" : "";
  const unitOptions = [
    { label: `week${plural}`, value: "week" },
    { label: `month${plural}`, value: "month" },
    ...(values.unit === "custom" ? [{ label: "Custom", value: "custom" }] : []),
  ];
  const repeats = values.unit === "week" || values.unit === "month";

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} className="h-full min-h-0">
        <Tabs
          value={section}
          onValueChange={(v) => setSection(v as Section | "delete")}
          orientation="vertical"
          className="project--category-edit"
        >
          <DialogTitle className="project--category-edit__title">
            {title}
          </DialogTitle>
          <div className="project--category-edit__body">
            <div className="project--category-edit__sidebar">
              <TabsList
                ref={navRef}
                aria-label="Category settings"
                className="project--category-edit__nav"
              >
                {SECTIONS.map((s, i) => (
                  <TabsTrigger
                    key={s.value}
                    value={s.value}
                    disabled={steps && i > reached}
                    className="project--category-edit__tab"
                  >
                    {steps && (
                      <span className="project--category-edit__step">
                        {i + 1}
                      </span>
                    )}
                    {s.label}
                  </TabsTrigger>
                ))}
                {onDelete && (
                  <TabsTrigger
                    value="delete"
                    className="project--category-edit__tab project--category-edit__tab--danger"
                  >
                    Delete
                  </TabsTrigger>
                )}
              </TabsList>
            </div>

            <div className="project--category-edit__main">
              <div className="project--category-edit__content">
                <TabsContent
                  value="general"
                  className="stack-col items-stretch gap-5"
                >
                  <InputControl
                    control={form.control}
                    name="name"
                    label="Name"
                    placeholder={UNNAMED}
                    autoFocus={steps}
                  />

                  <CheckboxControl
                    control={form.control}
                    name="showInFilter"
                    label="Show in filter"
                    description="Untick for occasional events."
                  />

                  <CheckboxControl
                    control={form.control}
                    name="isDefault"
                    label="Use as default"
                    description="New projects start in this category when none is picked."
                  />
                </TabsContent>

                <TabsContent
                  value="schedule"
                  className="stack-col items-stretch gap-4"
                >
                  <FormField
                    control={form.control}
                    name="repeats"
                    render={() => (
                      <FormItem data-testid="form-item-schedule">
                        <FormLabel>Repeats</FormLabel>
                        <FormControl>
                          <Select
                            aria-label="Repeats"
                            options={SCHEDULE_OPTIONS}
                            value={
                              SCHEDULE_OPTIONS.find(
                                (o) => o.value === schedule,
                              ) ?? null
                            }
                            onChange={(o) => o && pickSchedule(o.value)}
                            isSearchable={false}
                          />
                        </FormControl>
                        <FormDescription>
                          Your new projects will have the dates and time filled
                          in automatically.
                        </FormDescription>
                      </FormItem>
                    )}
                  />

                  {values.repeats && (
                    <>
                      {values.advanced && (
                        <>
                          <div className="stack-col items-stretch gap-2">
                            <FormLabel>
                              {repeats ? "Repeat every" : "Repeats"}
                            </FormLabel>
                            <div className="flex items-start gap-2">
                              {repeats && (
                                <FormField
                                  control={form.control}
                                  name="interval"
                                  render={({ field }) => (
                                    <FormItem className="w-20">
                                      <FormControl>
                                        <NumberInput
                                          aria-label="Repeat every"
                                          value={field.value}
                                          onChange={(v) => field.onChange(v)}
                                          min={1}
                                          max={99}
                                          precision={0}
                                          clampValueOnBlur
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />
                              )}
                              <FormField
                                control={form.control}
                                name="unit"
                                render={({ field }) => (
                                  <FormItem
                                    className="w-44"
                                    data-testid="form-item-unit"
                                  >
                                    <FormControl>
                                      <Select
                                        aria-label="Repeat unit"
                                        options={unitOptions}
                                        value={
                                          unitOptions.find(
                                            (o) => o.value === field.value,
                                          ) ?? null
                                        }
                                        onChange={(o) =>
                                          o && field.onChange(o.value)
                                        }
                                        isSearchable={false}
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />
                            </div>
                          </div>

                          {values.unit === "week" && (
                            <FormField
                              control={form.control}
                              name="weekdays"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Repeat on</FormLabel>
                                  <WeekdayPicker
                                    value={field.value}
                                    onChange={field.onChange}
                                    multiple
                                  />
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}

                          {values.unit === "month" && (
                            <div className="stack-col items-stretch gap-2">
                              <FormLabel>Repeat on</FormLabel>
                              <div className="flex flex-wrap items-center gap-2">
                                <FormField
                                  control={form.control}
                                  name="week"
                                  render={({ field }) => {
                                    const options = (
                                      [1, 2, 3, 4, -1] as WeekOfMonth[]
                                    ).map((w) => ({
                                      label: WEEK_OF_MONTH_NAMES[w],
                                      value: w,
                                    }));
                                    return (
                                      <FormItem
                                        className="w-32"
                                        data-testid="form-item-week"
                                      >
                                        <FormControl>
                                          <Select
                                            aria-label="Which week"
                                            options={options}
                                            value={
                                              options.find(
                                                (o) => o.value === field.value,
                                              ) ?? null
                                            }
                                            onChange={(o) =>
                                              o && field.onChange(o.value)
                                            }
                                            isSearchable={false}
                                          />
                                        </FormControl>
                                      </FormItem>
                                    );
                                  }}
                                />
                                <FormField
                                  control={form.control}
                                  name="monthWeekday"
                                  render={({ field }) => (
                                    <WeekdayPicker
                                      value={[field.value]}
                                      onChange={(v) => field.onChange(v[0])}
                                      multiple={false}
                                    />
                                  )}
                                />
                              </div>
                            </div>
                          )}

                          {anchorOptions.length > 0 && (
                            <div className="sm:w-1/2">
                              <SelectControl
                                control={form.control}
                                name="anchor"
                                label="Next one is on"
                                options={anchorOptions}
                                isSearchable={false}
                              />
                            </div>
                          )}
                        </>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <TimeInputControl
                          control={form.control}
                          name="startTime"
                          label="Starts at"
                        />
                        <SelectControl
                          control={form.control}
                          name="durationMinutes"
                          label="Usually lasts"
                          isClearable
                          placeholder="Not set"
                          options={[
                            ...new Set(
                              [...DURATIONS, values.durationMinutes].filter(
                                (x): x is number => x != null && x > 0,
                              ),
                            ),
                          ]
                            .sort((a, b) => a - b)
                            .map((m) => ({
                              label: formatDuration(m),
                              value: m,
                            }))}
                        />
                      </div>

                      {cadence && preview.length > 0 && (
                        <div
                          className="flex items-start gap-3 rounded-md bg-surface-secondary p-3"
                          data-testid="category-schedule-summary"
                        >
                          <FaRegCalendarCheck className="mt-0.5 shrink-0 text-fill-success" />
                          <div className="stack-col items-stretch gap-0.5 min-w-0">
                            <p className="text-sm font-semibold">
                              {describeCadence(cadence)}
                              {values.startTime &&
                                `, ${formatTimeLabel(values.startTime)}`}
                              {values.startTime &&
                                values.durationMinutes &&
                                ` to ${formatTimeLabel(addMinutes(values.startTime, values.durationMinutes))}`}
                            </p>
                            <p className="text-sm text-secondary">
                              Next:{" "}
                              {preview
                                .map((d) => format(d, "EEE d MMM"))
                                .join(", ")}
                            </p>
                          </div>
                        </div>
                      )}
                      {values.unit === "custom" && (
                        <p className="text-sm text-secondary">
                          This category uses a custom schedule (
                          <code>{initialCategory.recurrence}</code>) that can't
                          be edited here.
                        </p>
                      )}
                    </>
                  )}
                </TabsContent>

                <TabsContent
                  value="template"
                  className="stack-col items-stretch gap-3"
                >
                  <SelectControl
                    control={form.control}
                    name="templateProjectId"
                    label="Start from"
                    description="New projects in this category start as a copy of this project."
                    options={projectOptions}
                  />
                </TabsContent>

                <TabsContent
                  value="automation"
                  className="stack-col items-stretch gap-4"
                >
                  <CheckboxControl
                    control={form.control}
                    name="autoCreateProjects"
                    label="Automatically create my projects"
                    description={
                      values.repeats
                        ? "Your project will be created the day after your previous one."
                        : "Set a schedule to use this."
                    }
                    disabled={!values.repeats}
                  />

                  <CheckboxControl
                    control={form.control}
                    name="autoPresent"
                    label="Show on virtual screens automatically"
                    description="Switches the screens you pick to each project before it starts."
                  />
                  {values.autoPresent &&
                    (screens.length === 0 ? (
                      <p className="text-sm text-secondary">
                        You don't have any virtual screens yet.
                      </p>
                    ) : (
                      <>
                        <SelectControl
                          control={form.control}
                          name="autoPresentScreenIds"
                          label="Show on"
                          aria-label="Show on"
                          description="You can change the default output in virtual screen settings."
                          isMulti
                          placeholder="Pick virtual screens…"
                          options={screens.map((s) => ({
                            label: s.name,
                            value: s.id,
                          }))}
                        />
                        <div className="sm:w-1/2">
                          <SelectControl
                            control={form.control}
                            name="autoPresentLeadMinutes"
                            label="When to switch"
                            aria-label="When to switch"
                            isSearchable={false}
                            options={LEAD_OPTIONS}
                          />
                        </div>
                        {values.autoPresentScreenIds.length > 0 && (
                          <div
                            className="flex items-center gap-3 rounded-md bg-surface-secondary p-3"
                            data-testid="category-auto-present-summary"
                          >
                            <FaDesktop className="shrink-0 text-fill-success" />
                            <p className="text-sm font-semibold">
                              {describeAutoPresent(
                                values.autoPresentLeadMinutes,
                                values.repeats ? values.startTime : null,
                              )}
                            </p>
                          </div>
                        )}
                      </>
                    ))}

                  {recordingEnabled && (
                    <>
                      <CheckboxControl
                        control={form.control}
                        name="captureAutoRecord"
                        label="Record automatically"
                        description="Records each project, so you can watch it back later."
                      />
                      {values.captureAutoRecord && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <SelectControl
                            control={form.control}
                            name="captureLeadMinutes"
                            label="Start"
                            aria-label="Start"
                            isSearchable={false}
                            options={RECORD_LEAD_OPTIONS}
                          />
                          <SelectControl
                            control={form.control}
                            name="captureTrailMinutes"
                            label="Stop"
                            aria-label="Stop"
                            isSearchable={false}
                            options={RECORD_TRAIL_OPTIONS}
                          />
                        </div>
                      )}
                      {values.captureAutoRecord && (
                        <div
                          className="flex items-start gap-3 rounded-md bg-surface-secondary p-3"
                          data-testid="category-auto-record-summary"
                        >
                          <FaVideo className="mt-0.5 shrink-0 text-fill-success" />
                          <RecordSummary
                            {...describeAutoRecord(
                              values.captureLeadMinutes,
                              values.captureTrailMinutes,
                              values.repeats ? values.startTime : null,
                              values.durationMinutes,
                            )}
                          />
                        </div>
                      )}
                    </>
                  )}
                </TabsContent>

                {onDelete && (
                  <TabsContent
                    value="delete"
                    className="stack-col items-start gap-3"
                  >
                    <p className="text-sm text-secondary">
                      Projects in this category are kept, but lose their
                      category. This can't be undone.
                    </p>
                    <PopConfirm
                      title="Delete this category?"
                      description="Projects in it are kept, but lose their category."
                      okText="Delete"
                      cancelText="Cancel"
                      onConfirm={onDelete}
                    >
                      <Button variant="destructive">Delete category</Button>
                    </PopConfirm>
                  </TabsContent>
                )}

                {error ? (
                  <Alert
                    variant="destructive"
                    title="Error performing this operation"
                  >
                    {extractError(error).message}
                  </Alert>
                ) : null}
              </div>

              <div className="project--category-edit__footer">
                {steps && index > 0 ? (
                  <Button
                    variant="outline"
                    className="ml-auto"
                    onClick={() => setSection(SECTIONS[index - 1]!.value)}
                  >
                    Back
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className="ml-auto"
                    onClick={onCancel}
                  >
                    Cancel
                  </Button>
                )}
                {/* Keyed so Next never becomes the submit button mid-click */}
                {steps && !isLast ? (
                  <Button key="next" variant="success" onClick={goNext}>
                    Next
                  </Button>
                ) : (
                  <Button
                    key="submit"
                    variant="success"
                    type="submit"
                    isLoading={form.formState.isSubmitting}
                  >
                    {submitText}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Tabs>
      </form>
    </Form>
  );
}
