import { getCodeFromError } from "@repo/lib";
import { toast } from "react-toastify";

const SAVE_DELAY_MS = 300;
const pending = new Map<
  string,
  { timer: ReturnType<typeof setTimeout>; save: () => void }
>();
const warnedNotMember = new Set<string>();

// Closing the tab doesn't wait for the delay
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    for (const { timer, save } of pending.values()) {
      clearTimeout(timer);
      save();
    }
  });
}

export const debounceSave = (id: string, save: () => Promise<unknown>) => {
  const run = () => {
    pending.delete(id);
    void save();
  };
  clearTimeout(pending.get(id)?.timer);
  pending.set(id, { timer: setTimeout(run, SAVE_DELAY_MS), save: run });
};

export const saveFailed = (error: unknown, what: string) => {
  if (getCodeFromError(error as Error) !== "DNIED") {
    toast.error(`Couldn't save the ${what} for the organization`);
    return;
  }
  if (warnedNotMember.has(what)) return;
  warnedNotMember.add(what);
  toast.error(
    `Only members of the organization can change its ${what}s. This change stays in this project, and may be undone.`,
  );
};
