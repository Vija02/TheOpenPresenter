import { MAIN_LOOK_KEY } from "@repo/base-types";
import { LookSummary } from "@repo/layout";
import {
  Button,
  Input,
  PopConfirm,
  Popover,
  PopoverContent,
  PopoverMenuItem,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@repo/ui";
import { cx } from "class-variance-authority";
import { useId, useState } from "react";
import { MdCheckCircle, MdMoreHoriz } from "react-icons/md";
import { VscAdd, VscCopy, VscEdit, VscTrash } from "react-icons/vsc";

import { LookPluginList } from "./LookPluginList";
import { LookPreview } from "./LookPreview";
import { useLooksContext } from "./context";
import { LOOK_TYPES } from "./kinds";
import { SamplePlugin, useLooks } from "./useLooks";

/** Every look by type, or the selected one */
export const LooksBrowser = ({
  selectedKey,
  onSelect,
  sample,
}: {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  sample: SamplePlugin | null;
}) => {
  const { looks, createLook, duplicateLook } = useLooks();
  const { usedBy } = useLooksContext();
  // Built-in looks are copied to change them
  const selected =
    looks.find((look) => look.key === selectedKey && !look.builtIn) ?? null;

  if (selected) {
    return (
      <LookDetail
        look={selected}
        onDeleted={() => onSelect(null)}
        onDuplicated={onSelect}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6 py-2">
      {LOOK_TYPES.map(({ key: type, title, plural, icon: Icon }) => {
        const ofType = looks.filter((look) => look.type === type);
        return (
          <section
            key={type}
            aria-label={plural}
            className="flex flex-col gap-2"
          >
            <div className="flex items-center gap-2">
              <Icon className="size-4 text-secondary" />
              <h3 className="text-sm font-medium">{plural}</h3>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {ofType.map((look) => (
                <LookCard
                  key={look.key}
                  look={look}
                  sample={sample}
                  usedBy={usedBy?.(look.key) ?? []}
                  onEdit={() => onSelect(look.key)}
                  onDuplicate={() => onSelect(duplicateLook(look.key))}
                />
              ))}
              <li>
                <NewLookButton
                  title={title}
                  onCreate={(name) => onSelect(createLook(type, name))}
                />
              </li>
            </ul>
          </section>
        );
      })}
    </div>
  );
};

const NEW_LOOK_CLASS =
  "flex h-full min-h-32 w-full flex-col items-center justify-center gap-1 rounded-sm border border-dashed border-stroke p-3 text-xs text-secondary transition-colors cursor-pointer hover:bg-surface-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** A new look, showing as its type's look until changed */
const NewLookButton = ({
  title,
  onCreate,
}: {
  title: string;
  onCreate: (name: string) => void;
}) => (
  <button
    type="button"
    onClick={() => onCreate(title)}
    aria-label={`New ${title.toLowerCase()} look`}
    className={NEW_LOOK_CLASS}
  >
    <VscAdd className="size-4" />
    New look
  </button>
);

/** Says on hover why what it wraps can't be used. Disabled buttons get no hover, so it wraps them */
const WhyDisabled = ({
  reason,
  children,
}: {
  reason: string | null;
  children: React.ReactNode;
}) =>
  reason ? (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="block">{children}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{reason}</TooltipContent>
    </Tooltip>
  ) : (
    <>{children}</>
  );

const DELETE_ITEM_CLASS =
  "flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm font-medium text-fill-destructive transition-colors cursor-pointer hover:bg-surface-primary-hover focus-visible:bg-surface-primary-hover focus:outline-none";

const LookCard = ({
  look,
  sample,
  usedBy,
  onEdit,
  onDuplicate,
}: {
  look: LookSummary;
  sample: SamplePlugin | null;
  /** Outputs showing it */
  usedBy: string[];
  onEdit: () => void;
  onDuplicate: () => void;
}) => {
  const { setLookHidden, deleteLook } = useLooks();
  // Each plugin as it always shows: what every other look falls back to
  const isMain = look.key === MAIN_LOOK_KEY;
  const isOn = isMain || !look.hidden;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <li className="relative">
      <WhyDisabled
        reason={
          isMain
            ? "This is the main default view. Make a new main view look for another style"
            : null
        }
      >
        <button
          type="button"
          aria-pressed={isOn}
          aria-disabled={isMain || undefined}
          aria-label={look.name}
          title={
            isMain ? undefined : isOn ? "Click to turn off" : "Click to turn on"
          }
          onClick={() => {
            if (!isMain) setLookHidden(look.key, isOn);
          }}
          className={cx(
            "flex w-full flex-col gap-2 rounded-sm border bg-surface-primary p-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isMain ? "cursor-default" : "cursor-pointer",
            isOn
              ? "border-accent"
              : "border-stroke hover:border-stroke-emphasis",
          )}
        >
          <LookPreview
            lookKey={look.key}
            pluginName={sample?.pluginName ?? null}
            className={cx(!isOn && "opacity-40 grayscale")}
          />
          {/* Room on the right for the menu */}
          <span className="flex min-h-8 items-center gap-2 pl-1 pr-9">
            {isOn ? (
              <MdCheckCircle className="size-4 shrink-0 text-accent" />
            ) : (
              <span className="size-4 shrink-0 rounded-full border-2 border-stroke" />
            )}
            <span
              className={cx(
                "min-w-0 flex-1 truncate text-sm font-medium",
                !isOn && "text-secondary",
              )}
            >
              {look.name}
            </span>
          </span>
        </button>
      </WhyDisabled>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="absolute bottom-2 right-2 size-7"
            aria-label={`More for ${look.name}`}
          >
            <MdMoreHoriz className="size-5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          hideArrow
          hideCloseButton
          className="w-56 p-1"
        >
          {look.builtIn ? (
            <WhyDisabled reason="Built-in looks can't be changed. Duplicate it to make your own">
              <PopoverMenuItem icon={<VscEdit />} label="Edit" disabled />
            </WhyDisabled>
          ) : (
            <PopoverMenuItem icon={<VscEdit />} label="Edit" onClick={onEdit} />
          )}
          <PopoverMenuItem
            icon={<VscCopy />}
            label="Duplicate"
            onClick={onDuplicate}
          />
          {look.builtIn ? (
            <WhyDisabled
              reason={
                isMain
                  ? "Built-in looks can't be deleted"
                  : "Built-in looks can't be deleted, only turned off"
              }
            >
              <PopoverMenuItem
                icon={<VscTrash />}
                label="Delete"
                className="text-fill-destructive"
                disabled
              />
            </WhyDisabled>
          ) : usedBy.length > 0 ? (
            <PopoverMenuItem
              icon={<VscTrash />}
              label="Delete"
              className="text-fill-destructive"
              disabled
              description={`Pick another look on ${usedBy.join(", ")} first`}
            />
          ) : (
            <PopConfirm
              title="Delete look"
              description={`Delete ${look.name} from every project? Outputs still showing it elsewhere go back to main.`}
              okText="Delete"
              onConfirm={() => {
                setMenuOpen(false);
                void deleteLook(look.key);
              }}
            >
              {/* Not a menu item: those close the menu, and this with it */}
              <button type="button" className={DELETE_ITEM_CLASS}>
                <VscTrash className="shrink-0" />
                Delete
              </button>
            </PopConfirm>
          )}
        </PopoverContent>
      </Popover>
    </li>
  );
};

const LookDetail = ({
  look,
  onDeleted,
  onDuplicated,
}: {
  look: LookSummary;
  onDeleted: () => void;
  onDuplicated: (key: string) => void;
}) => {
  const { duplicateLook, renameLook, deleteLook } = useLooks();
  const nameId = useId();
  const usedBy = useLooksContext().usedBy?.(look.key) ?? [];
  const typeTitle =
    LOOK_TYPES.find((type) => type.key === look.type)?.title ?? look.type;

  return (
    <div className="flex flex-col gap-4 py-2">
      <div className="flex max-w-md flex-col gap-1">
        <label htmlFor={nameId} className="text-xs font-medium">
          Name
        </label>
        <Input
          id={nameId}
          value={look.name}
          onChange={(e) => renameLook(look.key, e.target.value)}
          onBlur={(e) =>
            !e.target.value.trim() && renameLook(look.key, typeTitle)
          }
        />
      </div>

      <LookPluginList lookKey={look.key} lookName={look.name} />

      <div className="flex flex-wrap items-center gap-2 border-t border-stroke pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onDuplicated(duplicateLook(look.key))}
        >
          <VscCopy />
          Duplicate
        </Button>
        <span className="flex-1" />
        {usedBy.length > 0 ? (
          <span className="text-xs text-tertiary">
            Pick another look on {usedBy.join(", ")} to delete it
          </span>
        ) : (
          <PopConfirm
            title="Delete look"
            description={`Delete ${look.name} from every project? Outputs still showing it elsewhere go back to main.`}
            okText="Delete"
            onConfirm={async () => {
              if (await deleteLook(look.key)) onDeleted();
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              className="text-fill-destructive"
              aria-label={`Delete ${look.name}`}
            >
              <VscTrash />
              Delete
            </Button>
          </PopConfirm>
        )}
      </div>
    </div>
  );
};
