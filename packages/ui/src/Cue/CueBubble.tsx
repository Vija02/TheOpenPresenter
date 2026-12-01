import { cn } from "@/lib/utils";
import { ReactNode } from "react";

import { Mascot, MascotMood } from "../Mascot";

export type CueBubbleProps = {
  mood?: MascotMood;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  mascotSize?: number;
  className?: string;
  "data-testid"?: string;
};

const BubbleText = ({
  title,
  children,
  actions,
  aside,
}: Pick<CueBubbleProps, "title" | "children" | "actions" | "aside">) => (
  <>
    {title && <p className="font-semibold leading-snug">{title}</p>}
    {children && (
      <div className="text-sm text-secondary leading-snug [&>*+*]:mt-1.5">
        {children}
      </div>
    )}
    {(actions || aside) && (
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
        <span className="text-sm">{aside}</span>
        <span className="flex gap-2">{actions}</span>
      </div>
    )}
  </>
);

export const CueBubble = ({
  mood,
  mascotSize = 64,
  className,
  "data-testid": testId,
  ...text
}: CueBubbleProps) => (
  <div
    className={cn(
      "ui--cue-bubble rounded-md border border-stroke bg-surface-primary shadow-lg p-4 flex gap-3 items-start",
      className,
    )}
    data-testid={testId}
  >
    {mood && <Mascot mood={mood} size={mascotSize} animate className="-mt-1" />}
    <div className="min-w-0 flex-1 stack-col items-stretch gap-1.5">
      <BubbleText {...text} />
    </div>
  </div>
);

export const CueCorner = ({
  mood,
  mascotSize = 140,
  className,
  "data-testid": testId,
  ...text
}: CueBubbleProps) => (
  <div
    className={cn(
      "fixed z-[60] right-4 left-4 flex items-end gap-1 sm:left-auto",
      mood ? "bottom-0 sm:w-[500px]" : "bottom-4 sm:w-[380px]",
      className,
    )}
    data-testid={testId}
  >
    {mood && (
      <Mascot
        mood={mood}
        size={mascotSize}
        animate
        className="shrink-0 max-sm:size-[100px]"
      />
    )}
    <div
      className={cn(
        "relative min-w-0 flex-1 stack-col items-stretch gap-1.5 rounded-md border border-stroke bg-surface-primary p-4 shadow-lg",
        mood && "mb-8 sm:mb-10",
      )}
    >
      {mood && (
        <span
          aria-hidden
          className="absolute -left-[7px] bottom-8 size-3 rotate-45 border-b border-l border-stroke bg-surface-primary"
        />
      )}
      <BubbleText {...text} />
    </div>
  </div>
);

/** Kept quiet, so it isn't mistaken for the way forward */
export const CueSkip = ({
  onClick,
  children = "Exit",
}: {
  onClick: () => void;
  children?: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="self-center cursor-pointer py-1 text-xs text-tertiary hover:text-secondary hover:underline"
    data-testid="cue-skip"
  >
    {children}
  </button>
);
