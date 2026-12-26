import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CardList, isExpired } from "@/components/account/Cards";
import { Overview } from "@/components/account/Overview";
import { PlanPanel } from "@/components/account/PlanPanel";
import { done } from "@/components/account/form-state";
import type { RentalState } from "@/lib/rentals/state";
import { box, daysAgo, outFor, rentals, TODAY } from "./fixtures";

const action = vi.fn(async () => done("Done."));
const actions = { pause: action, resume: action, cancel: action, keep: action, report: action, shipSingle: action };
const overview = (state: RentalState, more: Partial<Parameters<typeof Overview>[0]> = {}) => render(<Overview state={state} queued={[]} queueCount={0} reported={new Set()} actions={actions} {...more} />);
const plan = (state: RentalState, more: Partial<Parameters<typeof PlanPanel>[0]> = {}) => render(<PlanPanel state={state} monthOver={false} preview={false} today={TODAY} actions={actions} {...more} />);
const opened = (name: string) => { fireEvent.click(screen.getByRole("button", { name })); return screen.getByRole("dialog"); };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
});

describe("overview", () => {
  it("shows the state as the heading and the plan, orders and queue in numbers", () => {
    overview(rentals({ boxes: [outFor(3)], used: 2 }), { queueCount: 5 });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Return by March 28, 2027");
    const facts = screen.getByRole("region", { name: "Your plan and queue" });
    for (const words of ["Cinematic Gold", "$49.99 a month", "0 of 2 left", "5 discs"]) expect(facts).toHaveTextContent(words);
    expect(screen.getByRole("list", { name: "Where box 12 is" })).toHaveTextContent("With you");
  });

  it("gives one main button at most, in every state", () => {
    const states = [rentals({ plan: null }), rentals(), rentals({ status: "paused" }), rentals({ used: 2 }), rentals({ boxes: [box({ orders: 1 })], used: 1 }), rentals({ boxes: [outFor(24)] }), rentals({ boxes: [outFor(62)] })];
    for (const state of states) {
      const { container, unmount } = overview(state);
      expect(container.querySelectorAll(".ui-btn-primary").length).toBeLessThanOrEqual(1);
      unmount();
    }
  });

  it("asks for no order while a payment is open", () => {
    overview(rentals(), { queued: [Array(6).fill({ discId: "a", slug: "a", name: "Made", discLabel: null, format: "Blu-Ray", posterKey: null, posterColor: null, state: "ready", releaseDay: null }).map((disc, index) => ({ ...disc, discId: String(index) }))], before: <p>Your last monthly payment didn&apos;t go through</p> });
    expect(screen.queryByRole("link", { name: "Place order 1" })).toBeNull();
    expect(screen.getByText(/once your payment goes through/)).toBeInTheDocument();
  });

  it("says when a plan ends", () => {
    overview(rentals({ cancelAtPeriodEnd: true }));
    expect(screen.getByText("Plan ends March 26, 2027")).toBeInTheDocument();
  });

  it("does not promise a paused plan can be used, or a next payment, when it is ending", () => {
    const { unmount } = overview(rentals({ status: "paused", cancelAtPeriodEnd: true }));
    expect(screen.getByText(/Resume it to use it until then/)).toBeInTheDocument();
    unmount();
    plan(rentals({ status: "paused", cancelAtPeriodEnd: true }));
    expect(opened("Resume plan")).toHaveTextContent("Your plan still ends March 26, 2027.");
  });
});

describe("plan", () => {
  it("says what a pause and a cancellation do, and when", () => {
    plan(rentals({ boxes: [outFor(3)] }));
    expect(screen.getByText("$49.99 on March 26, 2027")).toBeInTheDocument();
    const pause = opened("Pause plan");
    expect(pause).toHaveTextContent("Resume before March 26, 2027 and it costs nothing. Resume later and you pay $49.99 that day for a new month.");
    expect(pause).toHaveTextContent("still go back by their return date");
    fireEvent.click(within(pause).getByRole("button", { name: "Don't pause" }));
    expect(opened("Cancel plan")).toHaveTextContent("Your plan ends March 26, 2027. You can use it until then, and you won't be charged again. There is no refund for this month.");
  });

  it("says in both dialogs what happens to an order 1 that waits, and asks for it alone from there", async () => {
    const first = rentals({ boxes: [box({ orders: 1 })], used: 1 });
    const { unmount } = plan(first);
    const pause = opened("Pause plan");
    expect(pause).toHaveTextContent(/Order 1 in box 12 hasn't shipped yet.*order 1 waits here until you resume/);
    fireEvent.click(within(pause).getByRole("button", { name: "Don't pause" }));
    const cancel = opened("Cancel plan");
    expect(cancel).toHaveTextContent("Place order 2 before March 26, 2027. After that you can't.");
    action.mockClear();
    fireEvent.click(within(cancel).getByRole("button", { name: "Ask us to ship order 1 alone" }));
    const answer = await within(cancel).findByText("You asked us to ship order 1. We'll email you.");
    await waitFor(() => expect(answer).toHaveFocus());
    expect(Object.fromEntries((action.mock.calls as unknown as [unknown, FormData][])[0]![1])).toEqual({ boxId: "box-1" });
    expect(cancel, "asking doesn't cancel").toHaveProperty("open", true);
    expect(within(cancel).getByRole("button", { name: "Cancel plan" })).toBeInTheDocument();
    unmount();

    const words = (state: RentalState, more = {}) => { const page = plan(state, more); const text = opened("Cancel plan").textContent; page.unmount(); return text; };
    expect(words(rentals({ boxes: [box({ orders: 1 })], used: 2 }))).toContain("you have no orders left this month");
    expect(words(rentals({ boxes: [box({ orders: 1 })], used: 1, status: "paused" }))).toContain("Resume your plan and place order 2 before March 26, 2027");
    expect(words(first, { monthOver: true })).toContain("Your plan ends today, so you can't place order 2 anymore.");
    expect(words(rentals({ boxes: [{ ...box({ orders: 1 }), singleRequestedAt: TODAY }], used: 1 }))).toMatch(/You asked us to ship order 1/);
    expect(words(rentals({ boxes: [box({ orders: 2 })], used: 2 })), "both orders are in").not.toContain("Order 1 in box");
  });

  it("names the price when resuming starts a new month, and says so when it is free", () => {
    const { unmount } = plan(rentals({ status: "paused" }));
    expect(screen.queryByRole("button", { name: "Pause plan" })).toBeNull();
    const free = opened("Resume plan");
    expect(free).toHaveTextContent("This costs nothing now. Your next payment is $49.99 on March 26, 2027.");
    expect(free.querySelector("input[name=cents]"), "the server gets the price this page said").toHaveValue("0");
    unmount();
    plan(rentals({ status: "paused", periodEnd: daysAgo(5) }), { monthOver: true });
    const dialog = opened("Resume plan");
    expect(dialog).toHaveTextContent("You pay $49.99 today, March 10, 2027.");
    expect(within(dialog).getByRole("button", { name: "Resume and pay $49.99" })).toBeInTheDocument();
    expect(dialog.querySelector("input[name=cents]")).toHaveValue("4999");
  });

  it("offers the way back from a cancellation, and no second one", () => {
    plan(rentals({ cancelAtPeriodEnd: true }));
    expect(screen.queryByRole("button", { name: "Cancel plan" })).toBeNull();
    expect(opened("Keep my plan")).toHaveTextContent("Your next payment is $49.99 on March 26, 2027.");
  });

  it("leads to the plans without one", () => {
    plan(rentals({ plan: null }));
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/subscribe");
  });
});

describe("cards", () => {
  const card = { id: "1", brand: "visa", last4: "4242", expMonth: 3, expYear: 2027, isDefault: true };
  it("work until the end of their month", () => {
    expect(isExpired(card, TODAY)).toBe(false);
    expect(isExpired({ ...card, expMonth: 2 }, TODAY)).toBe(true);
    expect(isExpired({ expMonth: 12, expYear: 2026 }, TODAY)).toBe(true);
  });
  it("warn when the card we charge has expired, and let the other one take over", () => {
    render(<CardList cards={[{ ...card, expMonth: 2 }, { ...card, id: "2", brand: "amex", last4: "0005", expYear: 2028, isDefault: false }]} today={TODAY} makeDefault={action} remove={action} />);
    expect(screen.getByText("Your default card has expired")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Make default" })).toHaveLength(1);
    expect(opened("Make default")).toHaveTextContent("Use the American Express ending in 0005?");
  });
});
