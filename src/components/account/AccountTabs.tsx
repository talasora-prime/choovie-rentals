"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/my-account", label: "Overview" },
  { href: "/my-account/orders", label: "Orders" },
  { href: "/my-account/subscriptions", label: "Plan" },
  { href: "/my-account/addresses", label: "Addresses" },
  { href: "/my-account/payment-methods", label: "Payment" },
  { href: "/my-account/account-details", label: "Details" },
];

const isOpen = (path: string, href: string) => path === href || (href !== "/my-account" && path.startsWith(`${href}/`));

/** All six sections in sight, also on a phone: two rows of three there, one row on a wide screen. */
export function AccountTabs() {
  const path = usePathname();
  return (
    <nav aria-label="My Account">
      <ul className="acc-tabs">
        {TABS.map((tab) => (
          <li key={tab.href}>
            <Link prefetch={false} href={tab.href} aria-current={isOpen(path, tab.href) ? "page" : undefined}>{tab.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
