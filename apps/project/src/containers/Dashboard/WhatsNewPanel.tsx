import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Link,
} from "@repo/ui";
import { useEffect, useMemo, useState } from "react";

import { ChangelogEntry, changelog } from "./changelog";

const PREVIEW_COUNT = 3;
const SEEN_KEY = "whatsNew.lastSeen";

const entryKey = (entry: ChangelogEntry) => `${entry.date}-${entry.title}`;

const formatDate = (date: string) =>
  // Noon so the date doesn't shift with the viewer's time zone
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

type DialogView =
  | { kind: "closed" }
  | { kind: "all" }
  | { kind: "entry"; entry: ChangelogEntry; fromAll: boolean };

export const WhatsNewPanel = () => {
  const [view, setView] = useState<DialogView>({ kind: "closed" });
  // Read once, so the dots stay for this visit and clear on the next
  const [lastSeen] = useState(() => localStorage.getItem(SEEN_KEY));
  const latest = changelog[0]?.date;

  useEffect(() => {
    if (latest) localStorage.setItem(SEEN_KEY, latest);
  }, [latest]);

  const isUnseen = (entry: ChangelogEntry) =>
    !!lastSeen && entry.date > lastSeen;

  const byYear = useMemo(() => {
    const groups = new Map<string, ChangelogEntry[]>();
    for (const entry of changelog) {
      const year = entry.date.slice(0, 4);
      groups.set(year, [...(groups.get(year) ?? []), entry]);
    }
    return [...groups];
  }, []);

  return (
    <section
      className="rounded-sm border border-stroke bg-surface-primary p-4 stack-col items-stretch gap-3"
      data-testid="whats-new-panel"
    >
      <h2 className="font-bold">What's new</h2>

      <ul className="stack-col items-stretch gap-0 divide-y divide-stroke">
        {changelog.slice(0, PREVIEW_COUNT).map((entry) => (
          <li key={entryKey(entry)} className="py-3 first:pt-0">
            <EntryItem
              entry={entry}
              unseen={isUnseen(entry)}
              onReadMore={() =>
                setView({ kind: "entry", entry, fromAll: false })
              }
            />
          </li>
        ))}
      </ul>

      {changelog.length > PREVIEW_COUNT && (
        <button
          type="button"
          className="cursor-pointer self-start text-sm text-accent hover:underline"
          onClick={() => setView({ kind: "all" })}
        >
          See all updates →
        </button>
      )}

      <Dialog
        open={view.kind !== "closed"}
        onOpenChange={(open) => !open && setView({ kind: "closed" })}
      >
        <DialogContent size="lg">
          {view.kind === "entry" ? (
            <>
              <DialogHeader>
                {view.fromAll && (
                  <button
                    type="button"
                    className="cursor-pointer self-start text-sm text-accent hover:underline"
                    onClick={() => setView({ kind: "all" })}
                  >
                    ← All updates
                  </button>
                )}
                <DialogTitle>{view.entry.title}</DialogTitle>
                <time
                  dateTime={view.entry.date}
                  className="text-xs text-tertiary"
                >
                  {formatDate(view.entry.date)}
                </time>
              </DialogHeader>
              <DialogBody className="pb-6 gap-3">
                {(view.entry.details ?? view.entry.body)
                  .split(/\n\s*\n/)
                  .map((paragraph, i) => (
                    <p key={i} className="text-sm">
                      {paragraph.trim()}
                    </p>
                  ))}
                {view.entry.link && (
                  <Link
                    href={view.entry.link}
                    isExternal
                    className="self-start text-sm"
                  >
                    Read the full post →
                  </Link>
                )}
              </DialogBody>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>What's new</DialogTitle>
              </DialogHeader>
              <DialogBody className="pb-6">
                {byYear.map(([year, entries]) => (
                  <div
                    key={year}
                    className="stack-col items-stretch gap-0 divide-y divide-stroke mb-4"
                  >
                    <h3 className="sticky top-0 bg-surface-primary py-1 text-sm font-bold text-tertiary">
                      {year}
                    </h3>
                    {entries.map((entry) => (
                      <div key={entryKey(entry)} className="py-3">
                        <EntryItem
                          entry={entry}
                          unseen={isUnseen(entry)}
                          onReadMore={() =>
                            setView({ kind: "entry", entry, fromAll: true })
                          }
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </DialogBody>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
};

const EntryItem = ({
  entry,
  unseen,
  onReadMore,
}: {
  entry: ChangelogEntry;
  unseen: boolean;
  onReadMore: () => void;
}) => (
  <article className="stack-col items-stretch gap-1">
    <div className="flex items-center gap-2">
      <h3 className="flex-1 text-sm font-semibold">{entry.title}</h3>
      {unseen && (
        <span className="size-2 shrink-0 rounded-full bg-red-500">
          <span className="sr-only">Unread</span>
        </span>
      )}
    </div>
    <p className="text-sm text-secondary">{entry.body}</p>
    <div className="flex items-center gap-2 text-xs">
      <time dateTime={entry.date} className="text-tertiary">
        {formatDate(entry.date)}
      </time>
      {entry.details ? (
        <button
          type="button"
          className="cursor-pointer text-accent hover:underline"
          onClick={onReadMore}
        >
          Read more
        </button>
      ) : (
        entry.link && (
          <Link href={entry.link} isExternal>
            Read more
          </Link>
        )
      )}
    </div>
  </article>
);
