import type { ReactNode } from "react";

import "./FullPageMessage.css";

export function FullPageMessage({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="ui--full-page-message">
      <h1 className="ui--full-page-message-title">{title}</h1>
      {children}
    </div>
  );
}
