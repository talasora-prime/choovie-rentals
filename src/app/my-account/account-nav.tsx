"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { logoutAction } from "./actions";
import { AccountIcon } from "./account-icon";

const links = [
  { href: "/my-account", label: "Dashboard" },
  { href: "/my-account/orders", label: "Orders" },
  { href: "/my-account/subscriptions", label: "My Subscriptions" },
  { href: "/my-account/addresses", label: "Addresses" },
  { href: "/my-account/payment-methods", label: "Payment methods" },
  { href: "/my-account/account-details", label: "Account details" },
];

function LogoutButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="inline-flex items-center gap-3 px-5 py-5 text-sm font-medium text-muted hover:text-gold" aria-busy={pending}>
      <AccountIcon name="log-out" className="size-[18px]" />
      {pending ? "Signing out…" : "Log out"}
    </button>
  );
}

export function AccountNav({ name }: { name: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <button
        type="button"
        className="btn-outline mb-3 w-full justify-center lg:hidden"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen((value) => !value)}
      >
        Account menu
      </button>
      <div id="account-menu" className={open ? "grid gap-6" : "hidden gap-6 lg:grid"}>
        <nav aria-label="Account" className="overflow-hidden rounded-lg border border-[#302c42] bg-[#0d0a23]">
          <div className="flex items-center gap-3 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[rgba(206,145,67,0.08)]">
              <AccountIcon name="user-round" className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block break-words text-sm font-medium text-white">{name}</span>
              <span className="block text-xs text-muted">Your Choovie account</span>
            </span>
          </div>
          <div className="h-px bg-[#302c42]" />
          <ul className="grid gap-1 p-2">
            {links.map((item) => {
              const current = item.href === "/my-account" ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={`flex h-12 items-center gap-4 rounded px-4 text-sm font-medium ${current ? "bg-[rgba(206,145,67,0.08)] text-gold" : "text-white hover:text-gold"}`}
                  >
                    {current ? <span className="h-6 w-0.5 shrink-0 bg-gold" aria-hidden="true" /> : <span className="w-0.5 shrink-0" aria-hidden="true" />}
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="h-px bg-[#302c42]" />
          <form action={logoutAction}>
            <LogoutButton />
          </form>
        </nav>
        <p className="flex items-start gap-2.5 px-3 text-xs leading-[18px] text-muted">
          <AccountIcon name="lock-keyhole" className="mt-0.5 size-4 shrink-0" />
          Your personal information is kept private and secure.
        </p>
      </div>
    </div>
  );
}
