import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonLook = "primary" | "secondary" | "quiet" | "danger";
type Shared = { look?: ButtonLook; size?: "md" | "sm"; block?: boolean; icon?: ReactNode; children: ReactNode; className?: string };

const classes = ({ look = "secondary", size = "md", block, className = "" }: Omit<Shared, "children" | "icon">) =>
  `ui-btn ui-btn-${look} ui-btn-${size}${block ? " ui-btn-block" : ""} ${className}`.trim();

/** One primary (gold) button per view. `busy` keeps the width and tells screen readers. */
export function Button({ look, size, block, icon, busy = false, children, className, disabled, type = "button", ...rest }: Shared & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} type={type} className={classes({ look, size, block, className })} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <span className="ui-spin" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function ButtonLink({ look, size, block, icon, children, className, href, prefetch }: Shared & { href: string; prefetch?: boolean }) {
  return (
    <Link href={href} prefetch={prefetch} className={classes({ look, size, block, className })}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
