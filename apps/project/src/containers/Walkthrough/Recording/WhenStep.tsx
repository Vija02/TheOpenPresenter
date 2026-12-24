import { WeekdayPicker } from "@/components/Category/WeekdayPicker";
import {
  categoryScheduleLabel,
  describeAutoRecord,
  lengthOptions,
} from "@/lib/categorySchedule";
import { CategoryFragment } from "@repo/graphql";
import { WEEKDAY_NAMES, Weekday } from "@repo/lib";
import {
  Button,
  Checkbox,
  DialogBody,
  DialogFooter,
  Label,
  Select,
  TimeInput,
} from "@repo/ui";
import { ReactNode } from "react";
import { FaVideo } from "react-icons/fa";
import { Link } from "wouter";

import { WalkthroughHeader } from "../WalkthroughHeader";

export type Meeting = { day: Weekday; time: string; duration: number };

export const WhenStep = ({
  noun,
  step,
  totalSteps,
  organizationSlug,
  meeting,
  onMeetingChange,
  categories,
  picked,
  onPickedChange,
  timeZonePicker,
  error,
  backLabel,
  onBack,
  nextLabel,
  onNext,
  canContinue,
  isLoading,
}: {
  noun: string;
  step?: number;
  totalSteps: number;
  organizationSlug: string;
  /** Set when there's no schedule to pick from yet */
  meeting: Meeting | null;
  onMeetingChange: (meeting: Meeting) => void;
  categories: CategoryFragment[];
  picked: string[];
  onPickedChange: (ids: string[]) => void;
  timeZonePicker: ReactNode;
  error: ReactNode;
  backLabel: string;
  onBack: () => void;
  nextLabel: string;
  onNext: () => void;
  canContinue: boolean;
  isLoading: boolean;
}) => (
  <>
    <WalkthroughHeader
      step={step}
      totalSteps={totalSteps}
      title={`Record your ${noun}s automatically`}
      description={
        meeting
          ? `Tell us when you meet. We'll start before each ${noun} and stop after it.`
          : `Pick which ones to record. We'll start before each ${noun} and stop after it.`
      }
    />
    <DialogBody>
      {meeting ? (
        <ScheduleFields
          noun={noun}
          meeting={meeting}
          onChange={onMeetingChange}
          timeZonePicker={timeZonePicker}
        />
      ) : (
        <div className="stack-col items-stretch gap-3 py-1">
          {categories.map((category) => (
            <CategoryRow
              key={category.id}
              category={category}
              checked={picked.includes(category.id)}
              onChange={(on) =>
                onPickedChange(
                  on
                    ? [...picked, category.id]
                    : picked.filter((id) => id !== category.id),
                )
              }
            />
          ))}
          <p className="text-sm text-secondary">
            To change the times, go to{" "}
            <Link href={`/o/${organizationSlug}/settings/categories`}>
              Categories
            </Link>
            .
          </p>
          {timeZonePicker}
        </div>
      )}
      {error}
    </DialogBody>
    <DialogFooter>
      <Button variant="ghost" onClick={onBack}>
        {backLabel}
      </Button>
      <Button
        variant="success"
        onClick={onNext}
        isLoading={isLoading}
        disabled={!canContinue}
      >
        {nextLabel}
      </Button>
    </DialogFooter>
  </>
);

const CategoryRow = ({
  category,
  checked,
  onChange,
}: {
  category: CategoryFragment;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const id = `recording-setup-${category.id}`;
  const schedule = categoryScheduleLabel(category);
  const { title, note } = describeAutoRecord(
    category.captureLeadMinutes,
    category.captureTrailMinutes,
    category.startTime,
    category.durationMinutes,
  );
  return (
    <label
      htmlFor={id}
      className={
        "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors " +
        (checked
          ? "border-accent bg-accent/10"
          : "border-stroke hover:border-accent hover:bg-surface-primary-hover")
      }
    >
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">{category.name}</span>
        {schedule && <span className="block text-secondary">{schedule}</span>}
        {checked && (
          <span className="block text-secondary">
            {title}
            {note && `. ${note}`}
          </span>
        )}
      </span>
    </label>
  );
};

const ScheduleFields = ({
  noun,
  meeting,
  onChange,
  timeZonePicker,
}: {
  noun: string;
  meeting: Meeting;
  onChange: (meeting: Meeting) => void;
  timeZonePicker: ReactNode;
}) => {
  const lengths = lengthOptions(meeting.duration);
  return (
    <div className="stack-col items-stretch gap-4 py-1">
      <div className="stack-col items-stretch gap-2">
        <Label>Which day is your {noun}?</Label>
        <WeekdayPicker
          value={[meeting.day]}
          onChange={([day]) => onChange({ ...meeting, day: day as Weekday })}
          multiple={false}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="stack-col items-stretch gap-2">
          <Label>Starts at</Label>
          <TimeInput
            aria-label="Starts at"
            value={meeting.time}
            onChange={(time) => onChange({ ...meeting, time })}
          />
        </div>
        <div className="stack-col items-stretch gap-2">
          <Label>Usually lasts</Label>
          <Select
            aria-label="Usually lasts"
            isSearchable={false}
            options={lengths}
            value={lengths.find((o) => o.value === meeting.duration) ?? null}
            onChange={(o) => o && onChange({ ...meeting, duration: o.value })}
          />
        </div>
      </div>
      {meeting.time && (
        <div className="flex items-start gap-3 rounded-md bg-surface-secondary p-3">
          <FaVideo className="mt-0.5 shrink-0 text-fill-success" />
          <div className="stack-col min-w-0 items-stretch gap-0.5 text-sm">
            <p className="font-semibold">
              {describeAutoRecord(15, 30, meeting.time, meeting.duration).title}
              , every {WEEKDAY_NAMES[meeting.day]}
            </p>
            {timeZonePicker}
          </div>
        </div>
      )}
    </div>
  );
};
