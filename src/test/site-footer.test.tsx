import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { SiteFooter } from "../components/SiteFooter";

describe("SiteFooter", () => {
  it("links the privacy policy", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy-policy");
  });

  it("links the terms and conditions", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "Terms and Conditions" })).toHaveAttribute(
      "href",
      "/terms-and-conditions",
    );
  });

  it("groups browse, choovie, and legal links under bold headings", () => {
    render(<SiteFooter />);
    for (const title of ["Browse", "Choovie", "Legal"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Movies" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "/faq");
  });

  it("links the social accounts and credits Talasora beside back to top", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute("href", "https://www.facebook.com/choovierentals/");
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://www.instagram.com/choovie_rentals/");
    expect(screen.getByRole("link", { name: "X" })).toHaveAttribute("href", "https://x.com/ChoovieRentals");
    expect(screen.getByText("Developed by Talasora")).toBeInTheDocument();
    expect(screen.queryByText(/DarkDev/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to top" })).toHaveAttribute("href", "#top");
  });
});
