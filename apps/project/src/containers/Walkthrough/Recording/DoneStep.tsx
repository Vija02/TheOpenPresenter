import { Button, DialogBody, DialogFooter } from "@repo/ui";
import { TbCategory } from "react-icons/tb";

import { WalkthroughHeader } from "../WalkthroughHeader";

export const DoneStep = ({
  noun,
  names,
  madeForThem,
  onClose,
}: {
  noun: string;
  names: string[];
  madeForThem: boolean;
  onClose: () => void;
}) => (
  <>
    <WalkthroughHeader
      title="Automatic recording is on"
      description="One thing to know: the category decides what gets recorded."
    />
    <DialogBody>
      <div className="stack-col items-stretch gap-4 py-1">
        <div className="stack-col items-stretch gap-2 rounded-md bg-surface-secondary p-3">
          <p className="text-sm text-secondary">
            {names.length > 1
              ? "Projects in these categories record by themselves:"
              : "Projects in this category record by themselves:"}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <TbCategory aria-hidden className="size-4 text-tertiary" />
            {names.map((name) => (
              <span
                key={name}
                className="rounded-full border border-accent bg-accent/10 px-3 py-1 text-sm font-medium"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
        <ul className="stack-col items-stretch gap-3 text-sm">
          {madeForThem && (
            <li>
              <p className="font-semibold">{`${noun[0]!.toUpperCase()}${noun.slice(1)}s we create`}</p>
              <p className="text-secondary">
                Nothing to do. They already have the right category, and the
                next one shows up in Projects within the hour.
              </p>
            </li>
          )}
          <li>
            <p className="font-semibold">Projects you create</p>
            <p className="text-secondary">
              Press <b>New</b>, then pick the category and the date.
            </p>
          </li>
          <li>
            <p className="font-semibold">Projects you already have</p>
            <p className="text-secondary">
              Press the pencil next to one, then set its category and date.
            </p>
          </li>
        </ul>
      </div>
    </DialogBody>
    <DialogFooter>
      <Button variant="success" onClick={onClose}>
        Got it
      </Button>
    </DialogFooter>
  </>
);
