"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const LINKS = [
  { href: "/staff", label: "Today" },
  { href: "/staff/orders", label: "Orders", also: "/staff/boxes" },
  { href: "/staff/check-in", label: "Check in" },
  { href: "/staff/fees", label: "Fees" },
  { href: "/staff/titles", label: "Titles and stock" },
  { href: "/staff/members", label: "Members" },
  { href: "/staff/codes", label: "Discount codes" },
  { href: "/staff/emails", label: "Emails" },
  { href: "/staff/jobs", label: "Jobs" },
  { href: "/staff/log", label: "Activity" },
];

export function StaffNav() {
  const path = (usePathname() ?? "").replace(/\/$/, "");
  const menu = useRef<HTMLUListElement>(null);
  // On a phone the menu is one line that scrolls sideways. Only the menu moves, never the page.
  useEffect(() => {
    const list = menu.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active) return;
    const [line, item] = [list.getBoundingClientRect(), active.getBoundingClientRect()];
    list.scrollLeft += item.left - line.left - (line.width - item.width) / 2;
  }, [path]);
  const under = (href: string) => path === href || (href !== "/staff" && path.startsWith(`${href}/`));
  return (
    <nav aria-label="Staff">
      <ul ref={menu} className="st-nav">
        {LINKS.map(({ href, label, also }) => (
          <li key={href}>
            <Link href={href} prefetch={false} aria-current={under(href) || (also && under(also)) ? "page" : undefined}>{label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
