"use client";

import { HeaderBar } from "./HeaderBar";

/**
 * Public header for every page. The layout already decides Login vs Account
 * and passes the cart count. Guests always show 0, even if a count is sent.
 */
export function SiteHeader({
  accountLabel = "Login",
  cartCount = 0,
}: {
  accountLabel?: "Login" | "Account";
  cartCount?: number;
}) {
  const count = accountLabel === "Account" ? cartCount : 0;
  return <HeaderBar accountLabel={accountLabel} cartCount={count} />;
}
