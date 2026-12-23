import { Button } from "@repo/ui";

export const IconButton = ({
  title,
  onClick,
  disabled,
  primary,
  className,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  className?: string;
  children: React.ReactNode;
}) => (
  <Button
    size="icon"
    variant={primary ? undefined : "ghost"}
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={className}
  >
    {children}
  </Button>
);
