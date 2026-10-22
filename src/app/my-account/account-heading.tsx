"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountIcon } from "./account-icon";

type Crumb = { href?: string; label: string };

const hub = {
  title: "My Account",
  description: "Your orders, subscriptions and details. All in one place.",
  continueBrowsing: true,
};

const night = {
  title: "My account",
  description: "Your account, your next movie night.",
  continueBrowsing: false,
};

function headingFor(pathname: string): { title: string; description?: string; crumbs: Crumb[]; continueBrowsing: boolean } {
  const home = { href: "/", label: "Home" };
  const account = { href: "/my-account", label: "My Account" };
  if (pathname === "/my-account") {
    return { ...hub, crumbs: [home, { label: "My Account" }] };
  }
  if (pathname.startsWith("/my-account/orders")) {
    return { ...night, crumbs: [home, account, { label: "Orders" }] };
  }
  if (pathname.startsWith("/my-account/subscriptions")) {
    return { ...night, crumbs: [home, account, { label: "My Subscriptions" }] };
  }
  if (pathname.startsWith("/my-account/addresses/billing")) {
    return { ...hub, crumbs: [home, account, { href: "/my-account/addresses", label: "Addresses" }, { label: "Billing Information" }] };
  }
  if (pathname.startsWith("/my-account/addresses/shipping")) {
    return { ...hub, crumbs: [home, account, { href: "/my-account/addresses", label: "Addresses" }, { label: "Shipping Details" }] };
  }
  if (pathname.startsWith("/my-account/addresses")) {
    return { ...night, crumbs: [home, account, { label: "Addresses" }] };
  }
  if (pathname.startsWith("/my-account/payment-methods")) {
    return { ...hub, crumbs: [home, account, { label: "Payment methods" }] };
  }
  if (pathname.startsWith("/my-account/account-details")) {
    return { ...hub, crumbs: [home, account, { label: "Account Details" }] };
  }
  return { ...night, crumbs: [home, account] };
}

export function AccountHeading() {
  const heading = headingFor(usePathname());
  return (
    <div className="grid gap-5">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-2.5 text-xs text-muted">
          {heading.crumbs.map((crumb, index) => (
            <li key={crumb.label} className="flex items-center gap-2.5">
              {index > 0 ? <AccountIcon name="chevron-right" className="size-3" /> : null}
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-white">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-white">{crumb.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-semibold leading-tight sm:text-[2rem] sm:leading-[42px]">{heading.title}</h1>
          {heading.description ? <p className="mt-2 text-base leading-[26px] text-muted">{heading.description}</p> : null}
        </div>
        {heading.continueBrowsing ? (
          <Link href="/product-type/movies" className="inline-flex h-11 shrink-0 items-center gap-2 text-sm font-medium text-gold">
            Continue browsing
            <AccountIcon name="arrow-up-right" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
