import { appData, formatDuration } from "@repo/lib";
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PiClockCounterClockwise, PiX } from "react-icons/pi";
import { toast } from "react-toastify";

import { formatDay } from "./format";

type PastSession = {
  id: string;
  projectName: string;
  startedAt: string;
  endedAt: string;
};

const pastSessionsUrl = (orgSlug: string, action = "") =>
  `/projectRecording/pastSessions${action}?organizationSlug=${encodeURIComponent(orgSlug)}`;

const send = async (url: string, ids: string[]) => {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CSRF-Token": appData.getCSRFToken() ?? "",
    },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw res;
  return res.json();
};

export const PastRecordings = ({
  orgSlug,
  asBanner = false,
}: {
  orgSlug: string;
  asBanner?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const { data: sessions = [], isError } = useQuery({
    queryKey: ["recordings", orgSlug, "past"],
    queryFn: async (): Promise<PastSession[]> => {
      const res = await fetch(pastSessionsUrl(orgSlug));
      if (!res.ok) throw new Error("Couldn't load the past recordings");
      return (await res.json()).sessions;
    },
    networkMode: "always",
  });

  if (isError || sessions.length === 0) return null;
  const found =
    sessions.length === 1
      ? "1 past recording found"
      : `${sessions.length} past recordings found`;
  return (
    <>
      {asBanner ? (
        <div
          className="mb-6 flex flex-wrap items-center gap-3 rounded-sm border border-blue-200 bg-blue-50 p-4"
          data-testid="past-recordings-banner"
        >
          <PiClockCounterClockwise className="size-6 shrink-0 text-blue-600" />
          <div className="min-w-48 flex-1">
            <p className="font-semibold">{found}</p>
            <p className="text-sm text-secondary">
              You can still watch back services you didn&apos;t record.
            </p>
          </div>
          <Button variant="info" onClick={() => setOpen(true)}>
            Show me
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <PiClockCounterClockwise />
          {found}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg" data-testid="past-recordings">
          <DialogHeader>
            <DialogTitle>Past recordings</DialogTitle>
            <DialogDescription>
              We found services that may not have been recorded. Would you like
              to keep them?
            </DialogDescription>
          </DialogHeader>
          <PastSessions
            orgSlug={orgSlug}
            sessions={sessions}
            onClose={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};

const PastSessions = ({
  orgSlug,
  sessions,
  onClose,
}: {
  orgSlug: string;
  sessions: PastSession[];
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState(() => sessions.map((s) => s.id));
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["recordings", orgSlug] });

  const add = useMutation({
    mutationFn: (): Promise<{ added: number }> =>
      send(pastSessionsUrl(orgSlug), picked),
    networkMode: "always",
    onSuccess: ({ added }) => {
      if (added === 0) {
        toast.info("Already added");
      } else {
        toast.success(
          added === 1 ? "Recording added" : `${added} recordings added`,
        );
      }
      onClose();
      return refresh();
    },
    onError: () =>
      toast.error("Couldn't add the recordings. Please try again."),
  });

  const dismiss = useMutation({
    mutationFn: (id: string) =>
      send(pastSessionsUrl(orgSlug, "/dismiss"), [id]),
    networkMode: "always",
    onSuccess: (_, id) => {
      setPicked((now) => now.filter((other) => other !== id));
      if (sessions.length === 1) onClose();
      return refresh();
    },
    onError: () => toast.error("Couldn't remove it. Please try again."),
  });
  const busy = add.isPending || dismiss.isPending;

  return (
    <>
      <DialogBody>
        <p className="mb-3 text-sm">
          {sessions.length === 1
            ? "The time is our best guess."
            : "Untick any you don't want. The times are our best guess."}
        </p>
        <ul className="divide-y divide-stroke rounded-sm border border-stroke">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center hover:bg-gray-50">
              <PastSessionRow
                session={s}
                checked={picked.includes(s.id)}
                onChange={(on) =>
                  setPicked((now) =>
                    on ? [...now, s.id] : now.filter((id) => id !== s.id),
                  )
                }
              />
              <Button
                variant="ghost"
                size="icon"
                className="mr-2 shrink-0"
                aria-label={`Don't show ${s.projectName || "Untitled"} again`}
                title="Don't show this again"
                disabled={busy}
                onClick={() => dismiss.mutate(s.id)}
              >
                <PiX className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="success"
          onClick={() => add.mutate()}
          isLoading={add.isPending}
          disabled={busy || picked.length === 0}
        >
          {picked.length > 1
            ? `Add ${picked.length} recordings`
            : "Add recording"}
        </Button>
      </DialogFooter>
    </>
  );
};

const PastSessionRow = ({
  session: s,
  checked,
  onChange,
}: {
  session: PastSession;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const id = `past-recording-${s.id}`;
  const start = new Date(s.startedAt).getTime();
  return (
    <label
      htmlFor={id}
      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-4 pr-2"
    >
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {s.projectName || "Untitled"}
        </span>
        <span className="block text-sm text-secondary">{formatDay(start)}</span>
      </span>
      <span className="shrink-0 text-sm tabular-nums text-secondary">
        {formatDuration(new Date(s.endedAt).getTime() - start)}
      </span>
    </label>
  );
};
