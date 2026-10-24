"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { logoutAction } from "./actions";
import { AccountIcon } from "./account-icon";
import { accountLibreClass, accountMotionClass } from "./ui";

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
    <button type="submit" className={`inline-flex min-h-11 items-center gap-3 rounded-sm px-5 py-5 text-sm font-medium leading-5 text-muted hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountLibreClass} ${accountMotionClass}`} aria-busy={pending}>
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
        className={`btn-outline mb-3 w-full justify-center active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none lg:hidden ${accountLibreClass}`}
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
              <span className={`block break-words text-sm font-medium leading-5 text-white ${accountLibreClass}`}>{name}</span>
              <span className={`block text-xs leading-[18px] text-muted ${accountLibreClass}`}>Your Choovie account</span>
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
                    className={`flex h-12 items-center gap-4 rounded px-4 text-sm font-medium leading-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] active:scale-[0.98] ${accountLibreClass} ${accountMotionClass} ${current ? "bg-[rgba(206,145,67,0.08)] text-gold" : "text-white hover:bg-white/[0.04] hover:text-gold"}`}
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
        <p className={`flex items-start gap-2.5 px-3 text-xs leading-[18px] text-muted ${accountLibreClass}`}>
          <AccountIcon name="lock-keyhole" className="mt-0.5 size-4 shrink-0" />
          Your personal information is kept private and secure.
        </p>
      </div>
    </div>
  );
}
