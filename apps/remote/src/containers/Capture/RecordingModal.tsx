import {
  useRescheduleCaptureMutation,
  useScheduleCaptureMutation,
  useSetCaptureStopMutation,
  useSkipAutoCaptureMutation,
  useStartCaptureMutation,
  useStopCaptureMutation,
  useUnscheduleCaptureMutation,
} from "@repo/graphql";
import { usePluginMetaData } from "@repo/shared";
import {
  Alert,
  Button,
  DateInput,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  HelpSheet,
  HelpTopic,
  Link,
  Popover,
  PopoverContent,
  PopoverMenuItem,
  PopoverTrigger,
  TimeInput,
  useNow,
  useOverlayToggle,
} from "@repo/ui";
import { ReactNode, useState } from "react";
import { MdAdd, MdClose } from "react-icons/md";
import { useSearch } from "wouter";

import { useCapture } from "../../contexts/capture";
import { Inputs } from "./Inputs";
import { useAction } from "./actions";
import "./index.css";
import { type CaptureTakeRow, takeEnd } from "./useProjectCapture";

const formatDuration = (ms: number, withSeconds = false) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return withSeconds ? `${m} min ${s} s` : `${m} min`;
  return withSeconds ? `${s} s` : "Under a minute";
};

const formatMinutes = (minutes: number) => formatDuration(minutes * 60_000);

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

const isSameDay = (a: string | number, b: string | number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

const formatWhen = (iso: string, now: number) =>
  isSameDay(iso, now)
    ? formatTime(iso)
    : `${formatDay(iso)}, ${formatTime(iso)}`;

const formatSpan = (start: string, end: string, now: number) =>
  `${isSameDay(start, now) ? "Today" : formatDay(start)}, ${formatTime(start)} to ${formatWhen(end, new Date(start).getTime())}`;

/** Links to the main app keep the remote's proxy settings */
const useAppLink = () => {
  const search = useSearch();
  const { orgSlug } = usePluginMetaData();
  return (path: string, params?: Record<string, string>) => {
    const query = new URLSearchParams(search);
    for (const [key, value] of Object.entries(params ?? {})) {
      query.set(key, value);
    }
    const qs = query.toString();
    return `/o/${orgSlug}${path}${qs ? `?${qs}` : ""}`;
  };
};

const RecordingModal = () => {
  const { isOpen, onToggle } = useOverlayToggle();
  const { takes, stale, inputsEnabled } = useCapture((s) => ({
    takes: s.takes,
    inputsEnabled: s.inputsEnabled,
    stale: s.stale,
  }));

  return (
    <Dialog open={isOpen ?? false} onOpenChange={onToggle ?? (() => {})}>
      <DialogContent size="lg">
        <DialogHeader>
          <div className="rt--capture-header">
            <DialogTitle>Recording</DialogTitle>
            <RecordingHelp />
          </div>
          <DialogDescription>
            Save what's shown in this project to watch back later.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="rt--capture">
            {stale && (
              <Alert
                variant="warning"
                title="Can't reach the server"
                subtitle="Recording carries on and catches up when it's back."
              />
            )}
            <RecordCard />
            <Scheduled />
            {inputsEnabled && <Inputs />}
            <PastRecordings takes={takes} />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onToggle}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default RecordingModal;

/** Hidden while recording: Stop is on its row */
const RecordCard = () => {
  const { projectId } = usePluginMetaData();
  const runningTake = useCapture((s) => s.runningTake);
  const { busy, run } = useAction();
  const [, startCapture] = useStartCaptureMutation();
  if (runningTake) return null;

  return (
    <div className="rt--capture-idle">
      <span className="rt--capture-idle-icon" aria-hidden>
        <span />
      </span>
      <div className="rt--capture-idle-text">
        <p className="text-sm font-semibold">Not recording</p>
        <p className="text-xs text-secondary">
          Start now and stop whenever you like.
        </p>
      </div>
      <Button
        variant="outline"
        onClick={() => void run("start", () => startCapture({ projectId }))}
        isLoading={busy === "start"}
      >
        <span className="rt--capture-dot" />
        Record
      </Button>
    </div>
  );
};

const RunningRow = ({ take }: { take: CaptureTakeRow }) => {
  const { busy, run } = useAction();
  const now = useNow();
  const appLink = useAppLink();
  const [, stopCapture] = useStopCaptureMutation();
  const [, setCaptureStop] = useSetCaptureStopMutation();
  const [custom, setCustom] = useState(false);
  // Going on until Stop would run into these
  const scheduled = useCapture((s) => s.scheduled);

  // No time: until someone presses Stop
  const setStop = (at: Date | null, after?: () => void) =>
    void run("stop-at", async () => {
      await setCaptureStop({
        takeId: take.id,
        stopsAt: at?.toISOString() ?? null,
      });
      after?.();
    });
  const stopsAt = take.stopsAt;

  return (
    <li className="rt--capture-take">
      <div className="rt--capture-status-text">
        <p className="rt--capture-status-title">
          <span className="rt--capture-dot" />
          Recording ·{" "}
          {formatDuration(now - new Date(take.startedAt).getTime(), true)}
        </p>
        <div className="rt--capture-status-detail text-xs">
          <p className="rt--capture-choices">
            <span>
              {stopsAt
                ? `Stops at ${formatWhen(stopsAt, now)}`
                : "Until someone presses Stop, up to 12 hours"}
            </span>
            {
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="rt--capture-link"
                    disabled={!!busy}
                  >
                    Change
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  hideArrow
                  hideCloseButton
                  className="w-64 p-1"
                >
                  {[15, 30, 60].map((minutes) => {
                    // From its stop time, or from now when it has none
                    const at = new Date(
                      (stopsAt ? new Date(stopsAt).getTime() : now) +
                        minutes * 60_000,
                    );
                    return (
                      <PopoverMenuItem
                        key={minutes}
                        label={
                          stopsAt
                            ? `${formatMinutes(minutes)} later`
                            : `In ${formatMinutes(minutes)}`
                        }
                        description={`Stops at ${formatTime(at.toISOString())}`}
                        onClick={() => setStop(at)}
                      />
                    );
                  })}
                  <PopoverMenuItem
                    label="Custom…"
                    description="Pick when it stops"
                    onClick={() => setCustom(true)}
                  />
                  {stopsAt && scheduled.length === 0 && (
                    <PopoverMenuItem
                      label="Keep going"
                      description="Until someone presses Stop, up to 12 hours"
                      onClick={() => setStop(null)}
                    />
                  )}
                </PopoverContent>
              </Popover>
            }
            <Link
              variant="unstyled"
              className="rt--capture-link"
              href={appLink("/recordings", { recording: take.id })}
              isExternal
            >
              Watch
            </Link>
          </p>
        </div>
      </div>
      <Button
        variant="destructive"
        size="sm"
        onClick={() => void run("stop", () => stopCapture({ takeId: take.id }))}
        isLoading={busy === "stop"}
      >
        Stop
      </Button>
      <Dialog open={custom} onOpenChange={setCustom}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>When should it stop?</DialogTitle>
          </DialogHeader>
          <DialogBody className="pb-6">
            {custom && (
              <StopAtForm
                initial={stopsAt ?? new Date(now + 30 * 60_000).toISOString()}
                saving={busy === "stop-at"}
                onCancel={() => setCustom(false)}
                onSave={(at) => setStop(at, () => setCustom(false))}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </li>
  );
};

/** A stop time. One that's already passed today means tomorrow */
const StopAtForm = ({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial: string;
  onSave: (at: Date) => void;
  onCancel: () => void;
  saving: boolean;
}) => {
  const [time, setTime] = useState(toTimeValue(initial));
  const now = Date.now();
  let at = time ? atTime(new Date(now), time) : null;
  const tomorrow = !!at && at.getTime() <= now;
  if (at && tomorrow) at = new Date(at.getTime() + 24 * 60 * 60_000);

  return (
    <form
      className="rt--capture-stop-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (at) onSave(at);
      }}
    >
      <div className="rt--capture-schedule-field">
        <span>Stop at</span>
        <TimeInput value={time} onChange={setTime} aria-label="Stop at" />
      </div>
      {tomorrow && <p className="text-xs text-secondary">That's tomorrow.</p>}
      <div className="rt--capture-schedule-actions">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!at} isLoading={saving}>
          Save
        </Button>
      </div>
    </form>
  );
};

type Times = { startsAt: string; stopsAt: string };

const toTimeValue = (iso: string) => {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const atTime = (day: Date, time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const at = new Date(day);
  at.setHours(h, m, 0, 0);
  return at;
};

/** An end before the start is the next day, for late services */
const ScheduleForm = ({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial: Times;
  onSave: (times: Times) => void;
  onCancel: () => void;
  saving: boolean;
}) => {
  const [day, setDay] = useState<Date | undefined>(new Date(initial.startsAt));
  const [startTime, setStartTime] = useState(toTimeValue(initial.startsAt));
  const [endTime, setEndTime] = useState(toTimeValue(initial.stopsAt));

  const start = day && startTime ? atTime(day, startTime) : null;
  let end = day && endTime ? atTime(day, endTime) : null;
  const nextDay = !!start && !!end && end <= start;
  if (end && nextDay) end = new Date(end.getTime() + 24 * 60 * 60_000);
  const complete = !!start && !!end;
  const problem = !complete
    ? null
    : start!.getTime() < Date.now()
      ? "Choose a start that hasn't passed."
      : end!.getTime() - start!.getTime() > 12 * 60 * 60_000
        ? "A recording can be up to 12 hours."
        : null;
  const valid = complete && !problem;

  return (
    <form
      className="rt--capture-schedule-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSave({ startsAt: start!.toISOString(), stopsAt: end!.toISOString() });
      }}
    >
      <div className="rt--capture-schedule-field">
        <span>Day</span>
        <DateInput
          value={day ?? null}
          onChange={setDay}
          clearable={false}
          aria-label="Day"
        />
      </div>
      <div className="rt--capture-schedule-field">
        <span>Start</span>
        <TimeInput
          value={startTime}
          onChange={setStartTime}
          aria-label="Start"
        />
      </div>
      <div className="rt--capture-schedule-field">
        <span>End</span>
        <TimeInput value={endTime} onChange={setEndTime} aria-label="End" />
      </div>
      {problem ? (
        <p className="text-xs text-fill-destructive">{problem}</p>
      ) : (
        nextDay && <p className="text-xs text-secondary">Ends the next day.</p>
      )}
      <div className="rt--capture-schedule-actions">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!valid} isLoading={saving}>
          Save
        </Button>
      </div>
    </form>
  );
};

const Scheduled = () => {
  const { projectId } = usePluginMetaData();
  const { scheduled, auto, autoSkipped, recordingCategory, runningTake } =
    useCapture((s) => ({
      scheduled: s.scheduled,
      auto: s.auto,
      autoSkipped: s.autoSkipped,
      recordingCategory: s.recordingCategory,
      runningTake: s.runningTake,
    }));
  const { busy, run, link } = useAction();
  // "new", or the id of the one being changed
  const [editing, setEditing] = useState<string | null>(null);
  const now = useNow();
  const [, scheduleCapture] = useScheduleCaptureMutation();
  const [, rescheduleCapture] = useRescheduleCaptureMutation();
  const [, unscheduleCapture] = useUnscheduleCaptureMutation();
  const [, skipAutoCapture] = useSkipAutoCaptureMutation();

  const save = (times: Times) =>
    void run("save", async () => {
      if (editing === "new") {
        await scheduleCapture({ projectId, ...times });
      } else if (editing) {
        await rescheduleCapture({ takeId: editing, ...times });
      }
      // Not reached when it fails, so the window stays open
      setEditing(null);
    });
  const skip = (value: boolean) =>
    void run("skip", () => skipAutoCapture({ projectId, skip: value }));

  const nextHour = () => {
    const hour = new Date(now);
    hour.setHours(hour.getHours() + 1, 0, 0, 0);
    return {
      startsAt: hour.toISOString(),
      stopsAt: new Date(hour.getTime() + 60 * 60_000).toISOString(),
    };
  };
  const editingTake = scheduled.find((t) => t.id === editing);
  const initial: Times = editingTake
    ? {
        startsAt: editingTake.startedAt,
        stopsAt: editingTake.stopsAt ?? nextHour().stopsAt,
      }
    : nextHour();

  const when = (times: { startsAt: string; stopsAt?: string | null }) =>
    new Date(times.startsAt).getTime() <= now
      ? "Starting…"
      : times.stopsAt
        ? formatSpan(times.startsAt, times.stopsAt, now)
        : formatWhen(times.startsAt, now);

  const rows: { at: number; node: ReactNode }[] = [];
  if (recordingCategory && autoSkipped) {
    rows.push({
      at: -Infinity,
      node: (
        <li key="auto" className="rt--capture-take">
          <div>
            <p className="text-sm text-secondary">Not recording this one</p>
            <p className="text-xs text-secondary">Automatic schedule</p>
          </div>
          {link("Record it after all", () => skip(false))}
        </li>
      ),
    });
  } else if (recordingCategory && auto) {
    rows.push({
      at: new Date(auto.startsAt).getTime(),
      node: (
        <li key="auto" className="rt--capture-take">
          <div>
            <p className="text-sm font-medium">{when(auto)}</p>
            <p className="text-xs text-secondary">Automatic schedule</p>
          </div>
          <Button
            variant="ghost"
            size="xs"
            className="rt--capture-header-button"
            disabled={!!busy}
            onClick={() => skip(true)}
            aria-label="Don't record this one"
            title="Don't record this one"
          >
            <MdClose />
          </Button>
        </li>
      ),
    });
  }
  for (const take of scheduled) {
    rows.push({
      at: new Date(take.startedAt).getTime(),
      node: (
        <li key={take.id} className="rt--capture-take">
          <div>
            <p className="text-sm font-medium">
              {when({ startsAt: take.startedAt, stopsAt: take.stopsAt })}
            </p>
            <p className="text-xs text-secondary">Set by hand</p>
          </div>
          <span className="rt--capture-choices">
            {link("Change times", () => setEditing(take.id))}
            {link("Remove", () =>
              run("remove", () => unscheduleCapture({ takeId: take.id })),
            )}
          </span>
        </li>
      ),
    });
  }
  rows.sort((x, y) => x.at - y.at);
  if (runningTake) {
    rows.unshift({
      at: -Infinity,
      node: <RunningRow key={runningTake.id} take={runningTake} />,
    });
  }

  return (
    <section className="rt--capture-section">
      <div className="rt--capture-section-header">
        <h3>Scheduled</h3>
        <Button
          variant="ghost"
          size="xs"
          className="rt--capture-header-button"
          onClick={() => setEditing("new")}
          aria-label="Schedule a recording"
          title="Schedule a recording"
        >
          <MdAdd />
        </Button>
      </div>
      {rows.length > 0 ? (
        <ul className="rt--capture-takes">{rows.map((r) => r.node)}</ul>
      ) : (
        <p className="text-sm text-secondary">Nothing scheduled.</p>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? "Schedule a recording" : "Change times"}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="pb-6">
            {editing !== null && (
              // Keyed so it starts from the right times each time it opens
              <ScheduleForm
                key={editing}
                initial={initial}
                saving={busy === "save"}
                onCancel={() => setEditing(null)}
                onSave={save}
              />
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </section>
  );
};

const RecordingHelp = () => {
  const appLink = useAppLink();
  const { recordingCategory, inputsEnabled } = useCapture((s) => ({
    recordingCategory: s.recordingCategory,
    inputsEnabled: s.inputsEnabled,
  }));
  const lead = recordingCategory?.leadMinutes ?? 15;
  const trail = recordingCategory?.trailMinutes ?? 30;
  return (
    <HelpSheet
      title="Recording"
      description={`A recording saves what this project shows as it happens: each slide, song and output, in order. You can play it back later to see exactly what was on screen and when.${inputsEnabled ? " Add cameras to record video and sound along with it." : ""}`}
      iconOnly
      data-testid="capture-help"
    >
      <HelpTopic title="Where do I watch it?">
        Press Watch here, or open{" "}
        <Link
          variant="unstyled"
          className="rt--capture-link"
          href={appLink("/recordings")}
          isExternal
        >
          Recordings
        </Link>
        . You can watch one while it's still recording.
      </HelpTopic>
      <HelpTopic title="How do I record every service?">
        In{" "}
        <Link
          variant="unstyled"
          className="rt--capture-link"
          href={appLink("/settings/categories")}
          isExternal
        >
          category settings
        </Link>
        , open a category's Automation tab and turn on Record automatically.
        Each project in it then records on its own.
      </HelpTopic>
      <HelpTopic title="When does it start and stop?">
        It starts {lead > 0 ? `${formatMinutes(lead)} before` : "at"} the
        project's time, and stops{" "}
        {trail > 0 ? `${formatMinutes(trail)} after` : "when"} it ends. The
        category sets these, and how long a service usually lasts (an hour if it
        isn't set). Projects without a time aren't recorded on their own.
      </HelpTopic>
      <HelpTopic title="The service is running over">
        While it's recording, press Change to stop it later, at a time you
        choose, or to keep going until someone presses Stop.
      </HelpTopic>
      <HelpTopic title="Can I pick the times myself?">
        Yes. Press + next to Scheduled. You can add as many as you like, as long
        as they don't overlap, up to 12 hours each. The automatic one still
        happens, unless one of yours covers the service itself.
      </HelpTopic>
      <HelpTopic title="I don't want to record this one">
        Press × on the automatic one before it starts. Record it after all
        undoes it. For one you scheduled, press Remove.
      </HelpTopic>
      <HelpTopic title="I pressed Record early">
        That's fine. It keeps going until someone presses Stop, or until the
        next one you scheduled starts. The automatic one won't start a second
        recording.
      </HelpTopic>
      <HelpTopic title="What if nobody presses Stop?">
        It stops by itself 12 hours after it started.
      </HelpTopic>
      <HelpTopic title="What if this device goes offline?">
        Recording carries on. The server keeps it, not this device.
      </HelpTopic>
      {inputsEnabled && (
        <>
          <HelpTopic title="How do I record video?">
            Press Camera next to Inputs. Use this computer, or scan the code
            with a phone. It records whenever this project does, and its video
            plays next to the screen when you watch.
          </HelpTopic>
          <HelpTopic title="What should the phone do while recording?">
            Stay on the camera page with the screen on. A stand and a charger
            help: an hour of video takes about 2 GB. Recordings are saved on the
            phone first, so a weak connection only delays the upload.
          </HelpTopic>
          <HelpTopic title="The camera page won't use the camera">
            Browsers only allow the camera on a secure (https) address. If this
            project runs on a computer here, open it from the cloud and connect
            the phone there instead.
          </HelpTopic>
          <HelpTopic title="How do I stop a camera recording?">
            Turn it off, here or on the camera page. Turn it on again whenever
            you like. To stop using it altogether, choose Disconnect from its ⋮
            menu; what it uploaded is kept. To use it again, press Connect.
          </HelpTopic>
        </>
      )}
    </HelpSheet>
  );
};

const PastRecordings = ({ takes }: { takes: CaptureTakeRow[] }) => {
  const now = useNow(60_000);
  const appLink = useAppLink();
  const past = takes.filter((t) => {
    const end = takeEnd(t);
    return (
      !t.cancelledAt &&
      new Date(t.startedAt).getTime() <= now &&
      end !== null &&
      new Date(end).getTime() <= now
    );
  });

  return (
    <section className="rt--capture-section">
      <div className="rt--capture-section-header">
        <h3>Past recordings</h3>
        <Link variant="unstyled" href={appLink("/recordings")} isExternal>
          <Button
            variant="ghost"
            size="xs"
            className="rt--capture-header-button"
          >
            See all
          </Button>
        </Link>
      </div>
      {past.length === 0 ? (
        <p className="text-sm text-secondary">
          Nothing recorded in this project yet.
        </p>
      ) : (
        <ul className="rt--capture-takes">
          {past.map((take) => {
            const end = takeEnd(take)!;
            return (
              <li key={take.id} className="rt--capture-take">
                <div>
                  <p className="text-sm font-medium">
                    {formatSpan(take.startedAt, end, now)}
                  </p>
                  <p className="text-xs text-secondary">
                    {formatDuration(
                      new Date(end).getTime() -
                        new Date(take.startedAt).getTime(),
                    )}
                  </p>
                </div>
                <Link
                  variant="unstyled"
                  className="rt--capture-link text-sm"
                  href={appLink("/recordings", { recording: take.id })}
                  isExternal
                >
                  Watch
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
