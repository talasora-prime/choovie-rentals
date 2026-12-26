"use client";

import Link from "next/link";
import { Dialog } from "@/components/ui/Dialog";
import { isCurrent, mainNav, QUEUE } from "./nav";

export default function MenuSheet({ signedIn, pathname, onClose }: { signedIn: boolean; pathname: string; onClose: () => void }) {
  const items = [...mainNav, { href: QUEUE, label: "Movie Queue" }, { href: "/my-account", label: signedIn ? "My Account" : "Log in" }];
  return (
    <Dialog open onClose={onClose} title="Menu" look="sheet">
      <nav aria-label="Menu">
        <ul className="site-sheet">
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} prefetch={false} onClick={onClose} aria-current={isCurrent(pathname, item.href) ? "page" : undefined}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </Dialog>
  );
}
