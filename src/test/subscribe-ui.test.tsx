import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { dollars, plans } from "../lib/plans";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode; className?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import Subscribe from "../app/subscribe/page";
import TwentyOff from "../app/20off/page";

describe("Subscribe plans", () => {
  it("keeps each plan price, first month, and account destination", () => {
    render(<Subscribe />);
    const jump = screen.getByRole("link", { name: /explore subscription options/i });
    expect(jump).toHaveAttribute("href", "#subscription-pricing");

    for (const plan of plans) {
      expect(screen.getByRole("heading", { name: plan.name })).toBeInTheDocument();
      expect(screen.getByText(dollars(plan.priceCents))).toBeInTheDocument();
      expect(screen.getByText(`First month ${dollars(plan.firstMonthCents)}`)).toBeInTheDocument();
    }

    const actions = screen.getAllByRole("link", { name: /get this plan/i });
    expect(actions.map((link) => link.getAttribute("href"))).toEqual(
      plans.map((plan) => `/my-account?plan=${plan.slug}`),
    );
  });

  it("shows the same plans at their first-month prices on /20off", () => {
    render(<TwentyOff />);
    for (const plan of plans) {
      expect(screen.getByText(dollars(plan.firstMonthCents))).toBeInTheDocument();
      expect(screen.getByText(`Then ${dollars(plan.priceCents)} / month`)).toBeInTheDocument();
    }
    expect(screen.getAllByRole("link", { name: /get this plan/i }).map((link) => link.getAttribute("href"))).toEqual(
      plans.map((plan) => `/my-account?plan=${plan.slug}`),
    );
  });
});
