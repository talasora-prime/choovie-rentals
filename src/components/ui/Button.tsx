"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";

export type ButtonLook = "primary" | "secondary" | "quiet" | "danger";
type Shared = { look?: ButtonLook; size?: "md" | "sm"; block?: boolean; icon?: ReactNode; children: ReactNode; className?: string };

const classes = ({ look = "secondary", size = "md", block, className = "" }: Omit<Shared, "children" | "icon">) =>
  `ui-btn ui-btn-${look} ui-btn-${size}${block ? " ui-btn-block" : ""} ${className}`.trim();

// Stops a second click, and a form that is sent with Enter in one of its fields.
const wait = (event: MouseEvent) => event.preventDefault();

/**
 * One primary (gold) button per view. `busy` keeps the width and tells screen readers. A busy button is not `disabled`:
 * the browser would take the focus away, and people without a mouse would start again at the top of the page.
 */
export function Button({ look, size, block, icon, busy = false, children, className, type = "button", ...rest }: Shared & { busy?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} type={type} className={classes({ look, size, block, className })} {...(busy ? { onClick: wait, "aria-disabled": true, "aria-busy": true } : {})}>
      {busy ? <span className="ui-spin" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function ButtonLink({ look, size, block, icon, children, className, href, prefetch = false }: Shared & { href: string; prefetch?: boolean }) {
  return (
    <Link href={href} prefetch={prefetch} className={classes({ look, size, block, className })}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
