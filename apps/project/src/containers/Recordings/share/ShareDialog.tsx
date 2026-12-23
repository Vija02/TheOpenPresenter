import { formatDuration, parseDurationText } from "@repo/lib";
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogPortalContainerContext,
  DialogTitle,
  Input,
  useIsMobile,
} from "@repo/ui";
import { useRef, useState } from "react";
import { MdContentCopy, MdIosShare } from "react-icons/md";

import { formatClock, formatTimeOfDay } from "../format";
import { momentLink } from "./share";

type Moment = { position: number; from: number; to: number };

export const ShareDialog = ({
  open,
  onClose,
  container,
  ...moment
}: Moment & {
  open: boolean;
  onClose: () => void;
  container: HTMLElement | null;
}) => (
  <DialogPortalContainerContext.Provider value={container}>
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="md" phone="sheet">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
        </DialogHeader>
        <DialogBody className="md:pb-6">
          {open && <Share {...moment} />}
        </DialogBody>
      </DialogContent>
    </Dialog>
  </DialogPortalContainerContext.Provider>
);

const Share = ({ position, from, to }: Moment) => {
  const phone = useIsMobile();
  const [timed, setTimed] = useState(true);
  const [value, setValue] = useState(() => formatDuration(position - from));
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seconds = parseDurationText(value);
  // Untouched, it's exactly where the replay is, not the start of that second
  const at =
    value === formatDuration(position - from)
      ? position
      : seconds === undefined || from + seconds * 1000 > to
        ? null
        : from + seconds * 1000;
  const invalid = timed && at === null;
  const link = invalid
    ? null
    : momentLink(window.location.href, timed ? at : null);
  const canShare =
    link !== null && navigator.canShare?.({ url: link }) === true;

  const copy = async () => {
    if (!link) return;
    let done = false;
    try {
      await navigator.clipboard.writeText(link);
      done = true;
    } catch {
      input.current?.select();
      done = document.execCommand("copy");
    }
    setFailed(!done);
    if (!done) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const share = () =>
    link && void navigator.share({ url: link }).catch(() => {});

  const linkField = (
    <input
      ref={input}
      readOnly
      aria-label="Link"
      value={link ?? ""}
      // Not focused on opening, which would scroll to the link's end
      tabIndex={-1}
      onClick={(e) => e.currentTarget.select()}
      className={
        phone && !failed
          ? "sr-only"
          : `min-w-0 flex-1 truncate text-sm outline-none ${phone ? "w-full rounded-md border border-stroke bg-gray-50 p-3" : "bg-transparent"}`
      }
    />
  );
  const failure = failed && (
    <p className="mt-1 text-xs text-red-600">
      Couldn&apos;t copy it. Select the link to copy it yourself.
    </p>
  );
  const start = (
    <>
      <div className="flex items-center gap-3">
        <label className="flex cursor-pointer items-center gap-3">
          <Checkbox
            checked={timed}
            onCheckedChange={(checked) => setTimed(checked === true)}
          />
          Start at
        </label>
        <Input
          aria-label="Start time"
          inputMode="numeric"
          className="w-24 tabular-nums"
          value={value}
          disabled={!timed}
          aria-invalid={invalid}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void copy()}
        />
        {at !== null && (
          <span
            className={`text-xs tabular-nums text-secondary ${timed ? "" : "opacity-50"}`}
          >
            {phone ? formatTimeOfDay(at) : formatClock(at)}
          </span>
        )}
      </div>
      {invalid && (
        <p className="mt-1 text-xs text-red-600">
          Pick a time up to {formatDuration(to - from)}
        </p>
      )}
    </>
  );

  const note = (
    <p className="mt-3 text-xs text-secondary">
      Only people in your organization can open it.
    </p>
  );

  if (phone)
    return (
      <div className="text-sm">
        {start}
        <div className="mt-4 flex gap-2">
          <Button
            size="lg"
            variant={canShare ? "outline" : undefined}
            className="flex-1"
            disabled={!link}
            onClick={() => void copy()}
          >
            <MdContentCopy className="size-4" />
            {copied ? "Copied" : "Copy link"}
          </Button>
          {canShare && (
            <Button size="lg" className="flex-1" onClick={share}>
              <MdIosShare className="size-5" />
              Share
            </Button>
          )}
        </div>
        {failure}
        {linkField}
        {note}
      </div>
    );

  return (
    <div className="text-sm">
      <div className="flex items-center gap-1 rounded-md border border-stroke bg-gray-50 py-1 pl-3 pr-1">
        {linkField}
        <Button size="sm" disabled={!link} onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </Button>
        {canShare && (
          <Button
            size="icon"
            variant="ghost"
            title="More ways to share"
            onClick={share}
          >
            <MdIosShare className="size-5" />
          </Button>
        )}
      </div>
      {failure}
      <div className="mt-3 border-t border-stroke pt-3">{start}</div>
      {note}
    </div>
  );
};
