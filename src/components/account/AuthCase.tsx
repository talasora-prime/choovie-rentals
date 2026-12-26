import Link from "next/link";
import type { ReactNode } from "react";
import "./account.css";

export type Door = "login" | "register";

const DOORS = [
  { id: "login", label: "Log in", path: "/my-account" },
  { id: "register", label: "Create account", path: "/my-account/register" },
] as const;

/**
 * Log in and create an account are two disc cases on the shelf: one faces you, the other shows its spine and is one tap
 * away. On a phone the spines lie flat as two tabs. `query` keeps the page to go to next.
 */
export function AuthCase({ open, query = "", title, lede, children }: { open: Door | null; query?: string; title: string; lede?: ReactNode; children: ReactNode }) {
  const front = (
    <div className="acc-front">
      <h1>{title}</h1>
      {lede ? <div className="acc-lede">{lede}</div> : null}
      {children}
    </div>
  );
  return (
    <div className="acc-shelf">
      <div className="acc-cases">
        {open === null ? front : (
          <>
            <nav aria-label="Log in or create an account" className="acc-doors">
              {DOORS.map((door) => (
                <Link prefetch={false} key={door.id} href={`${door.path}${query}`} aria-current={door.id === open ? "page" : undefined} className={`acc-door acc-door-${door.id}`}>
                  <span>{door.label}</span>
                </Link>
              ))}
            </nav>
            {front}
          </>
        )}
      </div>
      <div className="ui-ledge" aria-hidden="true" />
    </div>
  );
}
