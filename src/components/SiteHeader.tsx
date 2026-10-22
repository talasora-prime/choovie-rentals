"use client";

import { HeaderBar } from "./HeaderBar";

/**
 * Public header for every page. The layout passes the member's name and the cart count.
 * Guests always show 0, even if a count is sent.
 */
export function SiteHeader({
  accountLabel = "Login",
  signedIn = false,
  cartCount = 0,
}: {
  accountLabel?: string;
  signedIn?: boolean;
  cartCount?: number;
}) {
  const count = signedIn ? cartCount : 0;
  return <HeaderBar accountLabel={accountLabel} cartCount={count} />;
}
