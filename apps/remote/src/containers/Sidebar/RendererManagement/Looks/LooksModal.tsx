import { LooksBrowser, useLooks } from "@repo/layout/looks";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui";
import { useState } from "react";

import { useSamplePlugins } from "./useSamplePlugins";

type LooksModalProps = {
  isOpen: boolean;
  /** The look being edited, else every look */
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  /** Back to the outputs */
  onBack: () => void;
  onDone: () => void;
};

const LooksModal = ({
  isOpen,
  selectedKey,
  onSelect,
  onBack,
  onDone,
}: LooksModalProps) => {
  const { looks } = useLooks();
  const samples = useSamplePlugins();
  const [samplePlugin, setSamplePlugin] = useState<string | null>(null);
  const sample =
    samples.find((entry) => entry.pluginName === samplePlugin) ??
    samples[0] ??
    null;

  // Built-in looks are copied to change them
  const selected =
    looks.find((look) => look.key === selectedKey && !look.builtIn) ?? null;

  return (
    <Dialog open={isOpen} onOpenChange={onDone}>
      <DialogContent
        size="full"
        className="desktop:w-[94vw] desktop:max-w-[1280px] desktop:h-[88vh] flex flex-col"
      >
        <DialogHeader className="px-3 pt-4 sm:px-6 sm:pt-6">
          {/* Room on the right for the close button */}
          <div className="flex items-center justify-between gap-3 pr-8">
            <DialogTitle className="min-w-0 truncate">
              <button
                type="button"
                onClick={() => (selected ? onSelect(null) : onBack())}
                className="text-tertiary hover:text-primary mr-2 cursor-pointer"
                aria-label={selected ? "Back to looks" : "Back to outputs"}
              >
                &larr;
              </button>
              {selected ? selected.name : "Looks"}
            </DialogTitle>
            {!selected && samples.length > 0 && (
              <label className="flex shrink-0 items-center gap-2 text-xs text-secondary">
                <span className="hidden sm:inline">Preview with</span>
                <select
                  aria-label="Preview with"
                  className="max-w-40 rounded-sm border border-stroke bg-surface-primary px-2 py-1 text-sm text-primary"
                  value={sample?.pluginName ?? ""}
                  onChange={(e) => setSamplePlugin(e.target.value)}
                >
                  {samples.map((entry) => (
                    <option key={entry.pluginName} value={entry.pluginName}>
                      {entry.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {!selected && (
            <p className="text-sm text-secondary">
              Create custom looks to customize how it looks on screen.
            </p>
          )}
        </DialogHeader>
        <DialogBody className="flex-1 min-h-0 px-3 sm:px-6">
          {samples.length === 0 && (
            <p className="mb-2 rounded-md bg-surface-secondary p-3 text-xs text-secondary">
              No plugin has sample content to preview with, so previews show
              what's live.
            </p>
          )}
          <LooksBrowser
            selectedKey={selectedKey}
            onSelect={onSelect}
            sample={sample}
          />
        </DialogBody>
        <DialogFooter className="px-3 pb-4 sm:px-6 sm:pb-6">
          {/* Back a step: the window closes from the outputs */}
          <Button onClick={() => (selected ? onSelect(null) : onBack())}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default LooksModal;
