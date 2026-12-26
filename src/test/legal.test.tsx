import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PrivacyPolicyPage from "@/app/privacy-policy/page";
import TermsPage from "@/app/terms-and-conditions/page";
import { dollars } from "@/lib/plans";
import { LABEL_FEE_CENTS, LABEL_FEE_DAY, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY, RETURN_WINDOW_STARTS } from "@/lib/rentals/rules";

const squeeze = (text: string) => text.replace(/\s+/g, "");
const saved = (name: string) => readFileSync(`src/test/fixtures/${name}-live-2026-12-26.txt`, "utf8").split("\n").filter(Boolean);

describe.each([
  { name: "terms", Page: TermsPage, title: "Terms and Conditions", sections: 13 },
  { name: "privacy", Page: PrivacyPolicyPage, title: "Privacy Policy", sections: 7 },
])("$name", ({ name, Page, title, sections }) => {
  it("has every line of the published text, in the same order, and no others", () => {
    render(<Page />);
    const page = document.querySelector(".doc")!;
    for (const nav of page.querySelectorAll("nav, details")) nav.remove();
    const [heading, ...lines] = saved(name);
    expect(heading).toBe(`Choovie Rentals, LLC ${title}`);
    // Only the section numbers are ours; on the live page they are list markers or missing.
    const shown = [...page.querySelectorAll("h2")].reduce((text, h2) => text.replace(squeeze(h2.textContent!), squeeze(h2.textContent!.replace(/^\d+\. /, ""))), squeeze(page.textContent!));
    expect(shown).toBe(squeeze(title + lines.join("")));
  });

  it("links every entry of the contents list to a section", () => {
    render(<Page />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const list = within(screen.getAllByRole("navigation", { name: "On this page" }).at(-1)!).getAllByRole("link");
    expect(list).toHaveLength(sections);
    for (const link of list) expect(document.getElementById(link.getAttribute("href")!.slice(1))?.tagName).toBe("SECTION");
  });
});

it("the return rules in the terms are the rules the site applies", () => {
  render(<TermsPage />);
  const rules = document.getElementById("return-window")!.textContent!;
  expect(RETURN_WINDOW_STARTS).toBe("2027-01-01");
  expect(rules).toContain("on or after January 1, 2027");
  expect(rules).toContain(`within ${RETURN_DAY} days after USPS confirms delivery`);
  expect(rules).toContain(`reminder ${RETURN_DAY - REMINDER_DAY} days before`);
  expect(rules).toContain(`by day ${LABEL_FEE_DAY} after delivery`);
  expect(rules).toContain(`by day ${PURCHASE_DAY} after delivery`);
  expect(rules.match(/\$\d+\.\d\d/g)).toEqual([dollars(LABEL_FEE_CENTS), dollars(LABEL_FEE_CENTS)]);
  expect(screen.getAllByRole("link", { name: "section 12" })[0]).toHaveAttribute("href", "#return-window");
});
