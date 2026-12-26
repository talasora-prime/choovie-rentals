import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FaqRoute from "@/app/faq/page";
import { FaqBrowser } from "@/components/faq/FaqBrowser";
import { HomeFaq } from "@/components/faq/HomeFaq";
import { PRIORITY_SHIPPING_CENTS } from "@/lib/checkout/types";
import { answerText, faqById, faqItems, filterFaq, homeFaq } from "@/lib/faq";
import { dollars, planBySlug, plans } from "@/lib/plans";
import { LABEL_FEE_CENTS, LABEL_FEE_DAY, ORDERS_PER_BOX, PURCHASE_DAY, REMINDER_DAY, RETURN_DAY, boxesPerMonth } from "@/lib/rentals/rules";

const answer = (id: string) => answerText(faqById(id));
const found = (query: string) => filterFaq(query).flatMap((group) => group.items.map((item) => item.id));
const openRoute = async (params = {}) => render(await FaqRoute({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  window.location.hash = "";
});

describe("what the FAQ says", () => {
  it("states the return rules the site applies", () => {
    const keep = answer("how-long-can-i-keep-my-rentals");
    expect(keep).toContain(`within ${RETURN_DAY} days of delivery`);
    expect(keep).toContain(`reminder ${RETURN_DAY - REMINDER_DAY} days before your return date`);
    const missed = answer("what-happens-if-i-miss-my-return-date");
    for (const day of [RETURN_DAY, LABEL_FEE_DAY, PURCHASE_DAY]) expect(missed).toContain(`Day ${day}: `);
    expect(missed).toContain("always email you before any charge");
    expect(missed).toContain("current replacement cost of each disc");
    expect(missed.match(/\$[\d.]*\d/g)).toEqual([dollars(LABEL_FEE_CENTS), dollars(LABEL_FEE_CENTS)]);
    for (const text of [keep, missed]) {
      expect(text).toContain("shipped on or after January 1, 2027");
      expect(text).toContain("shipped earlier follow the policy in effect when they shipped");
    }
  });

  it("explains the box with the real plan sizes", () => {
    const box = answer("how-does-choovie-ship-my-orders");
    const infinite = planBySlug("infinite")!;
    expect(ORDERS_PER_BOX).toBe(2);
    expect(box).toMatch(/^Two orders fill one box\./);
    expect(box).toContain(`An order is ${[...new Set(plans.map((plan) => plan.atATime))].join(" or ")} discs`);
    expect(box).toContain(`${boxesPerMonth(infinite)} boxes a month. Place all ${infinite.ordersPerMonth} orders at once`);
  });

  it("mentions no price that is not in the code", () => {
    const known = [0, LABEL_FEE_CENTS, PRIORITY_SHIPPING_CENTS, ...plans.map((plan) => plan.priceCents)].map(dollars);
    for (const item of faqItems) for (const price of answerText(item).match(/\$\d[\d.]*\d/g) ?? []) expect(known, item.id).toContain(price);
    expect(answer("what-do-i-pay-at-checkout")).toMatch(/^\$0\.00 today, included in your plan\./);
  });

  it("keeps one stable address per question", () => {
    expect(new Set(faqItems.map((item) => item.id)).size).toBe(faqItems.length);
    expect(faqItems).toHaveLength(23);
    for (const item of faqItems) expect(item.id).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("finding an answer", () => {
  it.each([
    ["late fee", "what-happens-if-i-miss-my-return-date"],
    ["due date", "how-long-can-i-keep-my-rentals"],
    ["PHONE", "can-i-call-for-help"],
    ["refund", "how-do-i-cancel-or-change-my-plan"],
    ["scratched", "what-if-a-disc-is-damaged"],
    ["hasn’t shipped", "why-hasnt-my-order-shipped-yet"],
  ])("finds %s", (query, id) => expect(found(query)).toContain(id));

  it("shows everything for an empty search and nothing for nonsense", () => {
    expect(found("  ")).toHaveLength(faqItems.length);
    expect(found("zzzz")).toEqual([]);
  });

  it("filters while typing, says how many, and recovers from no match", () => {
    render(<FaqBrowser />);
    const box = screen.getByRole("searchbox", { name: "Search the questions" });
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(screen.getByRole("status")).toHaveTextContent('0 answers for "zzzz"');
    fireEvent.click(screen.getByRole("button", { name: "Show all questions" }));
    expect(document.querySelectorAll("details")).toHaveLength(faqItems.length);
    fireEvent.change(box, { target: { value: "phone" } });
    expect(document.getElementById("can-i-call-for-help")).toHaveAttribute("open");
  });

  it("searches on the server too, for people without JavaScript", async () => {
    await openRoute({ q: "phone" });
    expect(document.querySelectorAll(".faq-item")).toHaveLength(1);
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "q");
    expect(screen.getByRole("searchbox").closest("form")).toHaveAttribute("action", "/faq");
    expect(screen.getByRole("search", { name: "Questions" })).toBeInTheDocument();
  });

  it("opens the question named in the address, also when a search hides it", async () => {
    render(<FaqBrowser initialQuery="phone" />);
    window.location.hash = "#how-long-can-i-keep-my-rentals";
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      await new Promise((done) => setTimeout(done, 50));
    });
    expect(document.getElementById("how-long-can-i-keep-my-rentals")).toHaveAttribute("open");
  });

  it("opens every answer for printing and closes them again", () => {
    render(<FaqBrowser />);
    fireEvent(window, new Event("beforeprint"));
    expect(document.querySelectorAll("details[open]")).toHaveLength(faqItems.length);
    fireEvent(window, new Event("afterprint"));
    expect(document.querySelectorAll("details[open]")).toHaveLength(0);
  });
});

it("gives search engines the same answers as people", async () => {
  await openRoute();
  const data = JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!);
  expect(data.mainEntity).toHaveLength(faqItems.length);
  expect(data.mainEntity[0].acceptedAnswer.text).toBe(answerText(faqItems[0]!));
});

it("shows the first questions on the home page as native, closed details", () => {
  render(<HomeFaq />);
  expect(document.querySelectorAll("details:not([open])")).toHaveLength(homeFaq.length);
  // The five the original shows on its home page, in its order.
  expect(screen.getAllByText(/\?$/, { selector: "summary" }).map((node) => node.textContent)).toEqual(["How does Choovie ship my orders?", "Why hasn't my order shipped yet?", "How long can I keep my rentals?", "What happens if I miss my return date?", "How do I return my discs?"]);
  expect(screen.getByRole("link", { name: /see all faq/i })).toHaveAttribute("href", "/faq");
});
