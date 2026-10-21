import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Routing is irrelevant here; Link only needs to render an anchor.
vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import PrivacyPolicyPage, { metadata as privacyMetadata } from "../app/privacy-policy/page";
import TermsPage, { metadata as termsMetadata } from "../app/terms-and-conditions/page";

/** Hrefs of the table-of-contents links, without the `#`. */
function tocTargets(): string[] {
  const toc = screen.getByRole("navigation", { name: "Table of contents" });
  return within(toc)
    .getAllByRole("link")
    .map((a) => (a.getAttribute("href") ?? "").replace(/^#/, ""));
}

describe("privacy policy page", () => {
  it("sets a page title and renders the H1", () => {
    render(<PrivacyPolicyPage />);
    expect(privacyMetadata.title).toContain("Privacy Policy");
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Privacy Policy");
  });

  it("links every TOC entry to a section that exists, with a matching heading", () => {
    render(<PrivacyPolicyPage />);
    const ids = tocTargets();
    // 7 numbered sections + the contact section.
    expect(ids).toHaveLength(8);
    for (const id of ids) {
      const section = document.getElementById(id);
      expect(section, `no element with id "${id}"`).toBeTruthy();
      const labelledBy = section?.getAttribute("aria-labelledby");
      expect(labelledBy).toBe(`${id}-heading`);
      expect(document.getElementById(labelledBy ?? ""), `no heading for #${id}`).toBeTruthy();
    }
  });

  it("shows the support email as a mailto link", () => {
    render(<PrivacyPolicyPage />);
    expect(document.querySelector('a[href="mailto:customersupport@choovierentals.com"]')).toBeTruthy();
  });
});

describe("terms and conditions page", () => {
  it("sets a page title and renders the H1", () => {
    render(<TermsPage />);
    expect(termsMetadata.title).toContain("Terms and Conditions");
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Terms & Conditions");
  });

  it("links every TOC entry to a section that exists, with a matching heading", () => {
    render(<TermsPage />);
    const ids = tocTargets();
    // 11 numbered sections + the contact section.
    expect(ids).toHaveLength(12);
    for (const id of ids) {
      const section = document.getElementById(id);
      expect(section, `no element with id "${id}"`).toBeTruthy();
      const labelledBy = section?.getAttribute("aria-labelledby");
      expect(labelledBy).toBe(`${id}-heading`);
      expect(document.getElementById(labelledBy ?? ""), `no heading for #${id}`).toBeTruthy();
    }
  });

  it("covers the key subscriber topics", () => {
    render(<TermsPage />);
    for (const topic of [
      "Subscription Plans and Billing",
      "Damaged Discs and Inspection",
      "Cancellation and Returns of Outstanding Orders",
      "Termination of Service",
    ]) {
      expect(screen.getAllByRole("heading", { level: 2, name: new RegExp(topic) }).length).toBeGreaterThan(0);
    }
  });
});
