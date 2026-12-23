import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from "@repo/ui";
import { useState } from "react";
import { FaCheck } from "react-icons/fa";
import { LuChevronsUpDown } from "react-icons/lu";
import { MdStar, MdStarOutline } from "react-icons/md";
import {
  VscDiscard,
  VscEdit,
  VscSave,
  VscSaveAs,
  VscTrash,
} from "react-icons/vsc";

import type { Choice } from "./mix";
import type { Mixes } from "./useMixes";

type Form = { kind: "saveAs" | "rename"; name: string; makeDefault: boolean };

/** Pick, save and share the recording's mixes */
export const MixMenu = ({
  mixes,
  edited,
  channels,
}: {
  mixes: Mixes;
  edited: boolean;
  channels: () => Record<string, Choice>;
}) => {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { current, defaultId } = mixes;

  const close = () => {
    setOpen(false);
    setForm(null);
    setConfirmDelete(false);
    setFailed(false);
  };

  // Stays open on failure, to say so
  const run = (action: () => Promise<unknown>) => {
    setFailed(false);
    setBusy(true);
    action()
      .then(close, (err: unknown) => {
        console.error(err);
        setFailed(true);
      })
      .finally(() => setBusy(false));
  };

  const submit = () => {
    const name = form?.name.trim();
    if (!form || !name || busy) return;
    if (form.kind === "saveAs") {
      run(() => mixes.saveAs(name, channels(), form.makeDefault));
    } else if (current) {
      run(() => mixes.rename(current.id, name));
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          className="max-w-48 text-primary"
          aria-label="Mix"
        >
          <span className="truncate">{current?.name ?? "Your mix"}</span>
          {edited && (
            <span className="stack-row shrink-0 gap-1 text-secondary">
              <span className="size-1.5 rounded-full bg-fill-warning" />
              Edited
            </span>
          )}
          <LuChevronsUpDown className="shrink-0 text-tertiary" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        hideArrow
        hideCloseButton
        className="w-64 p-1"
      >
        {form ? (
          <form
            className="p-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-sm font-medium">
              {form.kind === "saveAs" ? "Save as a new mix" : "Rename mix"}
            </p>
            <Input
              autoFocus
              aria-label="Mix name"
              placeholder="Name this mix..."
              maxLength={60}
              className="mt-2"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            {form.kind === "saveAs" && (
              <label className="stack-row mt-2 gap-2 text-xs text-secondary">
                <Checkbox
                  checked={form.makeDefault}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, makeDefault: checked === true })
                  }
                />
                Everyone hears it when they open this recording
              </label>
            )}
            <Failed show={failed} />
            <div className="stack-row mt-3 justify-end gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setForm(null);
                  setFailed(false);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="success"
                disabled={!form.name.trim() || busy}
              >
                {form.kind === "saveAs" ? "Save" : "Rename"}
              </Button>
            </div>
          </form>
        ) : confirmDelete && current ? (
          <div className="p-2">
            <p className="text-sm font-medium">Delete “{current.name}”?</p>
            <p className="mt-1 text-xs text-secondary">
              It&apos;s removed for everyone in your organization.
            </p>
            <Failed show={failed} />
            <div className="stack-row mt-3 justify-end gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setConfirmDelete(false);
                  setFailed(false);
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => run(() => mixes.remove(current.id))}
              >
                Delete
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="px-3 py-1 text-xs text-tertiary">Mixes</p>
            {mixes.mixes.length === 0 ? (
              <p className="px-3 pb-2 text-xs text-secondary">
                None saved yet. Save this one so everyone hears it.
              </p>
            ) : (
              <ul
                role="listbox"
                aria-label="Mixes"
                className="flex max-h-60 flex-col overflow-y-auto"
              >
                {mixes.mixes.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={m.id === current?.id}
                      className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-left text-sm text-primary hover:bg-surface-primary-hover"
                      onClick={() => {
                        mixes.pick(m.id);
                        close();
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{m.name}</p>
                        {(m.id === defaultId || m.createdBy) && (
                          <p className="stack-row gap-1 text-xs text-tertiary">
                            {m.id === defaultId && (
                              <>
                                <MdStar className="size-3 shrink-0 text-fill-warning" />
                                <span className="shrink-0">Default</span>
                              </>
                            )}
                            {m.id === defaultId && m.createdBy && (
                              <span aria-hidden>·</span>
                            )}
                            {m.createdBy && (
                              <span className="truncate">by {m.createdBy}</span>
                            )}
                          </p>
                        )}
                      </div>
                      {m.id === current?.id && (
                        <FaCheck className="size-3 shrink-0 text-tertiary" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="my-1 border-t border-stroke-disabled" />
            {current && edited && (
              <MenuItem
                icon={<VscSave />}
                label={`Save changes to “${current.name}”`}
                description="Everyone hears your changes"
                disabled={busy}
                onClick={() => run(() => mixes.save(channels()))}
              />
            )}
            {edited && (
              <MenuItem
                icon={<VscDiscard />}
                label="Undo my changes"
                description={
                  current ? `Go back to “${current.name}”` : "Start over"
                }
                onClick={() => {
                  mixes.reset();
                  close();
                }}
              />
            )}
            <MenuItem
              icon={<VscSaveAs />}
              label="Save as a new mix…"
              description="Shared with your organization"
              onClick={() =>
                setForm({
                  kind: "saveAs",
                  name: "",
                  makeDefault: defaultId === null,
                })
              }
            />
            {current && current.id !== defaultId && (
              <MenuItem
                icon={<MdStarOutline />}
                label={`Make “${current.name}” the default`}
                description="Everyone hears it when they open this recording"
                disabled={busy}
                onClick={() => run(() => mixes.makeDefault(current.id))}
              />
            )}
            {current && (
              <MenuItem
                icon={<VscEdit />}
                label="Rename…"
                onClick={() =>
                  setForm({
                    kind: "rename",
                    name: current.name,
                    makeDefault: false,
                  })
                }
              />
            )}
            {current && (
              <MenuItem
                icon={<VscTrash />}
                label="Delete…"
                destructive
                onClick={() => setConfirmDelete(true)}
              />
            )}
            <Failed show={failed} className="px-3 pb-1" />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
};

/** Looks like PopoverMenuItem, but leaves closing the menu to its action */
const MenuItem = ({
  icon,
  label,
  description,
  destructive,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  description?: string;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    disabled={disabled}
    className={cn(
      "flex w-full cursor-pointer items-start gap-2 rounded px-3 py-2 text-left text-sm transition-colors hover:bg-surface-primary-hover focus-visible:bg-surface-primary-hover focus:outline-none disabled:cursor-not-allowed disabled:opacity-60",
      destructive ? "text-fill-destructive" : "text-primary",
    )}
    onClick={onClick}
  >
    <span className="mt-0.5 shrink-0">{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="truncate font-medium">{label}</p>
      {description && <p className="text-xs text-tertiary">{description}</p>}
    </div>
  </button>
);

const Failed = ({ show, className }: { show: boolean; className?: string }) =>
  show ? (
    <p className={cn("mt-2 text-xs text-fill-destructive", className)}>
      That didn&apos;t work. Try again.
    </p>
  ) : null;
