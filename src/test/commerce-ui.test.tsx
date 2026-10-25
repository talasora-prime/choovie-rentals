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

const session = vi.hoisted(() => ({
  member: null as { id: string } | null,
  plan: null as {
    subscription: {
      status: "active" | "paused";
      plan: { name: string; discsPerMonth: number; atATime: number; ordersPerMonth: number };
    } | null;
  } | null,
}));

vi.mock("@/lib/account/member", () => ({
  getSessionMember: () => Promise.resolve(session.member),
}));

vi.mock("@/lib/queue/queue", () => ({
  listQueue: () => Promise.reject(new Error("queue store unavailable")),
}));

vi.mock("@/lib/account/plan-status", () => ({
  readMemberPlanStatus: () => Promise.resolve(session.plan),
}));

import { setCartMemberForTests } from "@/lib/cart/member";
import { MemoryRentalStore, setRentalStoreForTests } from "@/lib/cart/store";

import CartPage from "../app/cart/page";
import CheckoutPage from "../app/checkout/page";
import QueuePage from "../app/movie-que/page";

describe("commerce current state", () => {
  beforeEach(() => {
    session.member = null;
    session.plan = null;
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

  it("asks a guest to log in before showing a queue", async () => {
    render(await QueuePage());
    expect(screen.getByRole("heading", { name: "Log in to access your Movie Queue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/my-account?next=/movie-que");
    expect(screen.getByRole("link", { name: "View plans" })).toHaveAttribute("href", "/subscribe");
    expect(screen.queryByText(/Made|Stranger Things|Cinematic Gold/)).not.toBeInTheDocument();
  });

  it("shows an active plan without inventing queue rows", async () => {
    session.member = { id: "member-1" };
    session.plan = {
      subscription: {
        status: "active",
        plan: { name: "Cinematic Gold", discsPerMonth: 12, atATime: 6, ordersPerMonth: 2 },
      },
    };
    render(await QueuePage());
    expect(screen.getByRole("status", { name: "Queue unavailable" })).toBeInTheDocument();
    expect(screen.getByText(/cannot currently load/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /queue is empty|no titles saved/i })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cinematic Gold" })).toBeInTheDocument();
    expect(screen.getByText(/12 discs \/ month/)).toBeInTheDocument();
    expect(screen.getByText(/6 discs at a time/)).toBeInTheDocument();
    expect(screen.getByText(/2 orders \/ month/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse movies" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: "Browse shows" })).toHaveAttribute("href", "/product-type/tv-shows");
    expect(screen.getByRole("link", { name: "Review plan limits" })).toHaveAttribute("href", "/my-account/subscriptions");
    expect(screen.queryByRole("listitem", { name: /made|stranger things|reorder|drag/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps a signed-in member without an active plan off fake queue rows", async () => {
    session.member = { id: "member-2" };
    session.plan = { subscription: null };
    render(await QueuePage());
    expect(screen.getByRole("status", { name: "Queue unavailable" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No active plan" })).toBeInTheDocument();
    expect(screen.getByText(/Subscribe to a disc plan/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View subscription plans" })).toHaveAttribute("href", "/subscribe");
    expect(screen.queryByRole("heading", { name: /queue is empty|Cinematic Gold/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: /made|stranger things|reorder|drag/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
