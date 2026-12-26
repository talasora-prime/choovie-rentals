import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { setCartMemberForTests } from "@/lib/cart/member";
import { MemoryRentalStore, setRentalStoreForTests } from "@/lib/cart/store";

import CartPage from "../app/cart/page";
import CheckoutPage from "../app/checkout/page";

describe("commerce current state", () => {
  beforeEach(() => {
    setCartMemberForTests("member-1");
    setRentalStoreForTests(new MemoryRentalStore());
  });

  it("keeps an empty cart on real catalog links and a zero total", async () => {
    render(await CartPage());
    expect(screen.getByRole("heading", { level: 1, name: "Rental Cart" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your Rental Cart is Empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Movies" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: "Explore Shows" })).toHaveAttribute("href", "/product-type/tv-shows");
    expect(screen.getByRole("complementary", { name: "Cart totals" })).toHaveTextContent("$0.00");
    expect(screen.queryByRole("button", { name: /checkout|coupon|update cart/i })).not.toBeInTheDocument();
  });

  it("refuses checkout until a cart exists", async () => {
    render(await CheckoutPage());
    expect(screen.getByRole("heading", { level: 1, name: "Checkout" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your Rental Cart is Empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
    expect(screen.queryByRole("button", { name: /place order|pay/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/card number|street address/i)).not.toBeInTheDocument();
  });
});
