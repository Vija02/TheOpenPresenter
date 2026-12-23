import { Link as UiLink } from "@repo/ui";
import type { ReactNode } from "react";
import { Link } from "wouter";

export const BillingLink = ({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) =>
  /^https?:\/\//.test(href) ? (
    <UiLink href={href} isExternal variant="unstyled" className={className}>
      {children}
    </UiLink>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
