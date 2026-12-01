import { cn } from "@/lib/utils";
import { ReactNode } from "react";

import { Mascot, MascotMood } from "../Mascot";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import "./CueScreen.css";

export type CueScreenProps = {
  mood?: MascotMood;
  title: ReactNode;
  children?: ReactNode;
  body?: ReactNode;
  primary?: ReactNode;
  secondary?: ReactNode;
  mascotSize?: number;
  "data-testid"?: string;
};

export const CueScreen = ({
  mood = "hello",
  title,
  children,
  body,
  primary,
  secondary,
  mascotSize = 150,
  "data-testid": testId,
}: CueScreenProps) => (
  <Dialog open>
    <DialogContent
      size="xl"
      hideCloseButton
      initialFocus={false}
      className="ui--cue-screen"
      data-testid={testId}
    >
      <div className="ui--cue-screen__main">
        <div className="ui--cue-screen__hero">
          <Mascot mood={mood} size={mascotSize} animate />
        </div>
        <DialogTitle className="ui--cue-screen__title">{title}</DialogTitle>
        {children && <div className="ui--cue-screen__text">{children}</div>}
        {body && <div className="w-full pt-2">{body}</div>}
      </div>
      {(primary || secondary) && (
        <div className="ui--cue-screen__actions">
          {primary}
          {secondary}
        </div>
      )}
    </DialogContent>
  </Dialog>
);

export type CueChoiceProps = {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  "data-testid"?: string;
};

export const CueChoice = ({
  icon,
  title,
  description,
  onClick,
  busy,
  disabled,
  "data-testid": testId,
}: CueChoiceProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled || busy}
    aria-busy={busy}
    className={cn("ui--cue-choice", busy && "ui--cue-choice--busy")}
    data-testid={testId}
  >
    {icon && <span className="ui--cue-choice__icon">{icon}</span>}
    <span className="min-w-0 flex-1">
      <span className="block font-bold text-base">{title}</span>
      {description && (
        <span className="block text-sm text-secondary">{description}</span>
      )}
    </span>
  </button>
);
