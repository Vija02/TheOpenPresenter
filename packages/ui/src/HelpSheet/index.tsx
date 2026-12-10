import { ReactNode } from "react";
import { FaCircleInfo } from "react-icons/fa6";

import { Button } from "../components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../components/ui/sheet";
import "./HelpSheet.css";

/** Help opens from the side, so the screen it's on can stay short */
export const HelpSheet = ({
  title,
  description,
  iconOnly = false,
  children,
  "data-testid": testId,
}: {
  title: string;
  description?: ReactNode;
  iconOnly?: boolean;
  children: ReactNode;
  "data-testid"?: string;
}) => (
  <Sheet>
    {iconOnly ? (
      <SheetTrigger
        render={<Button size="xs" variant="ghost" />}
        aria-label="How does this work?"
        title="How does this work?"
        data-testid={testId}
      >
        <FaCircleInfo className="ui--help-sheet-icon" />
      </SheetTrigger>
    ) : (
      <SheetTrigger
        render={<Button size="xs" variant="outline" className="font-light" />}
        data-testid={testId}
      >
        <FaCircleInfo className="ui--help-sheet-icon" />
        <span className="md:hidden">Help</span>
        <span className="hidden md:inline">How does this work?</span>
      </SheetTrigger>
    )}

    <SheetContent
      side="right"
      className="w-full sm:max-w-md"
      data-testid={testId && `${testId}-panel`}
    >
      <SheetHeader className="border-b border-stroke">
        <SheetTitle className="ui--help-sheet-title">{title}</SheetTitle>
        {description && <SheetDescription>{description}</SheetDescription>}
      </SheetHeader>
      <div className="ui--help-sheet-body">{children}</div>
    </SheetContent>
  </Sheet>
);

export const HelpTopic = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="ui--help-topic">
    <h4 className="ui--help-topic-title">{title}</h4>
    <div className="ui--help-topic-body">{children}</div>
  </section>
);

export const HelpExample = ({ children }: { children: ReactNode }) => (
  <pre className="ui--help-example">{children}</pre>
);
