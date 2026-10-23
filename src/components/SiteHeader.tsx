"use client";

import { useEffect, useState } from "react";
import { HeaderBar } from "./HeaderBar";

/**
 * Public header for every page. The layout passes the member's name and the cart count.
 * Guests always show 0, even if a count is sent. Checkout can publish a new count
 * after an order without refreshing the page, which would otherwise leave checkout.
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
  const [count, setCount] = useState(cartCount);
  useEffect(() => {
    setCount(cartCount);
  }, [cartCount]);
  useEffect(() => {
    function onCount(event: Event) {
      const next = (event as CustomEvent<number>).detail;
      if (typeof next === "number" && Number.isFinite(next)) setCount(Math.max(0, next));
    }
    window.addEventListener("choovie-cart-count", onCount);
    return () => window.removeEventListener("choovie-cart-count", onCount);
  }, []);
  return <HeaderBar accountLabel={accountLabel} cartCount={signedIn ? count : 0} />;
}
