import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
    ...rest
  }: {
    href: string;
    className?: string;
    children?: ReactNode;
    "aria-current"?: "page" | undefined;
  }) => (
    <a href={href} className={className} aria-current={rest["aria-current"]}>
      {children}
    </a>
  ),
}));

import { HeaderBar } from "../components/HeaderBar";
import { SiteHeader } from "../components/SiteHeader";

beforeEach(() => {
  pathname.current = "/";
});

describe("HeaderBar", () => {
  it("marks the current page and leaves the other links plain", () => {
    pathname.current = "/faq";
    render(<HeaderBar accountLabel="Login" cartCount={0} />);
    const faq = screen.getAllByRole("link", { name: "FAQ" })[0];
    const home = screen.getAllByRole("link", { name: "Homepage" })[0];
    expect(faq).toHaveAttribute("aria-current", "page");
    expect(faq.className).toContain("text-gold");
    expect(home).not.toHaveAttribute("aria-current");
    expect(home.className).not.toMatch(/(^|\s)text-gold(\s|$)/);
  });

  it("shows 0 movies for a guest even when a count is passed", () => {
    render(<SiteHeader accountLabel="Login" cartCount={4} />);
    expect(screen.getByRole("button", { name: "Cart, 0 movies" })).toHaveTextContent("0");
  });

  it("shows the signed-in name and cart count", () => {
    render(<SiteHeader accountLabel="u9d9fbe6f6772cf76" signedIn cartCount={2} />);
    expect(screen.getByRole("link", { name: "u9d9fbe6f6772cf76" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cart, 2 movies" }));
    expect(screen.getByRole("dialog", { name: "Cart" })).toHaveTextContent("Cart · 2 movies");
  });

  it("highlights a mobile menu link only when it is the open page", () => {
    pathname.current = "/subscribe";
    render(<HeaderBar accountLabel="Login" cartCount={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("dialog", { name: "Menu" });
    const subscribe = menu.querySelector('a[href="/subscribe"]');
    const movies = menu.querySelector('a[href="/product-type/movies"]');
    expect(subscribe?.getAttribute("aria-current")).toBe("page");
    expect(subscribe?.className).toContain("text-gold");
    expect(movies?.className).not.toMatch(/(^|\s)text-gold(\s|$)/);
    expect(movies?.className).not.toContain("group-hover");
  });
});
