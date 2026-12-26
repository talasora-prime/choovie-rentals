import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Old promises and invented claims. docs/COPY.md says what to write instead. */
const FORBIDDEN: [string, RegExp][] = [
  ["no late fees", /\b(no|never|without)( a| any)? late[- ]fees?\b|late[- ]fee[- ]free/i],
  ["no due date", /\bno due dates?\b/i],
  ["keep them as long as you like", /\bas long as (you\b|your (subscription|plan)|subscribed)/i],
  ["return within 30 days", /\bwithin 30 days\b/i],
  ["bubble mailer", /bubble[- ]mailer|mailer sleeve|tracked mailer|return envelope/i],
  ["11 x 8.5", /\b11\s*[x×]\s*8\.5/i],
  ["$0.01", /\$0?\.01\b/],
  ["2-4 business days", /\b2\s?[-–]\s?4 business days/i],
  ["a count of titles", /\b(over|more than) [\d,]{3,} (titles|movies|discs)|\b\d,\d{3}\+? (titles|movies|discs)|\bthousands of\b/i],
  ["an invented promise", /scratch-free|laser-inspected|fulfillment hub|instant disc swap/i],
  ["unlimited", /\bunlimited\b/i],
  ["sample wording", /not in this sample|sample (discs|synopsis|catalog entry)|\d+-title sample|for this sample/i],
];

/** Old files of other lanes, not replaced yet. Delete a line when its file is gone or clean. This list must end empty. */
const WAITING = [
  "src/app/page.tsx",
  "src/app/product/[slug]/page.tsx",
  "src/components/cart/CartReview.tsx",
  "src/components/cart/CheckoutForm.tsx",
  "src/components/catalog/MovieBrowser.tsx",
  "src/components/home/HomeFaq.tsx",
  "src/components/home/HomePage.tsx",
  "src/components/shows/ShowsCatalog.tsx",
  "src/components/title/TitleActions.tsx",
  "src/lib/catalog-demo-data.ts",
  "src/lib/catalog.ts",
];

const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return path === "src/test" ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

const problems = (text: string) => FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);

describe("forbidden wording", () => {
  it.each([
    "No late fees. Shipped fast.", "There is no due date", "Keep discs as long as subscribed", "for as long as you wish", "an 11 × 8.5-inch bubble mailer",
    "Why am I being charged $0.01?", "2–4 business days", "Over 3,000 titles", "rent thousands of Blu-ray movies", "return all rented movies within 30 days", "All 4K discs are laser-inspected",
  ])("catches %s", (text) => expect(problems(text)).not.toEqual([]));

  it("leaves correct wording alone", () => {
    expect(problems("Mail your discs back within 21 days. A new label costs $7.00. Will I be charged a late fee? USPS takes 2-5 business days. $10.01")).toEqual([]);
  });

  it("appears nowhere in src", () => {
    const found = sourceFiles("src")
      .filter((path) => !WAITING.includes(path))
      .flatMap((path) => problems(withoutComments(readFileSync(path, "utf8"))).map((name) => `${path}: ${name}`));
    expect(found).toEqual([]);
  });
});
