import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemberNotice } from "@/components/plans/MemberNotice";
import { MonthSteps, PlanAnswers, ReturnLabel } from "@/components/plans/PlanAnswers";
import { PlanShelf } from "@/components/plans/PlanShelf";
import { PayForm } from "@/components/plans/PayForm";
import { CodeForm, Summary, quoteLines } from "@/components/plans/Summary";
import { planBySlug, plans } from "@/lib/plans";
import { LABEL_FEE_DAY, PURCHASE_DAY, RETURN_DAY } from "@/lib/rentals/rules";
import type { LiveSubscription } from "@/lib/rentals/state";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router, redirect: vi.fn() }));
vi.mock("@/app/subscribe/actions", () => ({}));
vi.mock("@/lib/payments/card-actions", () => ({}));
vi.mock("next/form", () => ({ default: ({ replace: _replace, scroll: _scroll, ...rest }: Record<string, unknown>) => <form {...rest} /> }));

const gold = planBySlug("cinematic-gold")!;
const offer = { id: "1", code: "20OFF", percentOff: 20 };
const day = new Date("2027-01-26T18:00:00Z");
const live = (more: Partial<LiveSubscription> = {}) => ({ id: "s", plan: gold, status: "active", periodStart: null, periodEnd: day, cancelAtPeriodEnd: false, ...more }) as LiveSubscription;

beforeEach(() => vi.clearAllMocks());

describe("the three plans", () => {
  it("shows discs, orders, boxes and the price of each, from the plan list", () => {
    render(<PlanShelf discs={[]} current={null} discount={null} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(plans.length);
    const words = [
      ["12 discs a month", "Cinematic Gold", "$49.99", "2 orders of 6 discs", "1 box of 12 discs"],
      ["16 discs a month", "The Masterpiece Collection", "$62.99", "2 orders of 8 discs", "1 box of 16 discs"],
      ["32 discs a month", "Infinite Cinema Pass", "$120.99", "4 orders of 8 discs", "2 boxes of 16 discs"],
    ];
    rows.forEach((row, index) => {
      for (const text of words[index]!) expect(row).toHaveTextContent(text);
      expect(within(row).getByRole("link", { name: `Choose this plan: ${plans[index]!.name}` })).toHaveAttribute("href", `/subscribe/start?plan=${plans[index]!.slug}`);
    });
  });

  it("marks the popular plan, and only that one", () => {
    render(<PlanShelf discs={[]} current={null} discount={null} />);
    expect(screen.getAllByText("Popular").map((mark) => mark.closest("li")!.dataset.plan)).toEqual(plans.filter((plan) => plan.popular).map((plan) => plan.slug));
  });

  it("draws one spine for every disc", () => {
    const { container } = render(<PlanShelf discs={[]} current={null} discount={null} />);
    const spines = [...container.querySelectorAll("li")].map((row) => row.querySelectorAll(".pl-spines > span").length);
    expect(spines).toEqual(plans.map((plan) => plan.discsPerMonth));
  });

  it("shows the first month and the price after it, and takes the code along", () => {
    render(<PlanShelf discs={[]} current={null} discount={offer} />);
    const row = screen.getAllByRole("listitem")[0]!;
    expect(row).toHaveTextContent("$39.99 for the first month");
    expect(row).toHaveTextContent("Then $49.99 a month");
    expect(within(row).getByRole("link")).toHaveAttribute("href", "/subscribe/start?plan=cinematic-gold&code=20OFF");
  });

  it("offers a member the change, not a second plan", () => {
    render(<PlanShelf discs={[]} current={gold} discount={null} />);
    expect(screen.getByText("Your plan now")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/subscribe/change?plan=masterpiece", "/subscribe/change?plan=infinite"]);
  });
});

describe("the return rules and answers", () => {
  it("state the days of the rules", () => {
    const { container } = render(<><MonthSteps /><ReturnLabel /></>);
    for (const n of [RETURN_DAY, LABEL_FEE_DAY, PURCHASE_DAY]) expect(container).toHaveTextContent(`Day ${n}`);
  });

  it("help to choose, count TV discs and say when you pay", () => {
    render(<PlanAnswers />);
    for (const question of ["Which plan fits me?", "How do TV shows count?", "When do I pay?"]) expect(screen.getByRole("heading", { name: question })).toBeInTheDocument();
  });

  it("link to the full answers", () => {
    render(<PlanAnswers />);
    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const link of links) expect(link.getAttribute("href")).toMatch(/^\/(faq#|terms|my-account)/);
  });
});

describe("what a member sees", () => {
  const cases: [string, Parameters<typeof MemberNotice>[0], RegExp][] = [
    ["running", { live: live(), unpaid: null, ended: null }, /You are on Cinematic Gold.*\$49\.99 a month\. Next payment January 26, 2027/],
    ["paused", { live: live({ status: "paused" }), unpaid: null, ended: null }, /Plan paused.*You keep your queue/],
    ["ending", { live: live({ cancelAtPeriodEnd: true }), unpaid: null, ended: null }, /Plan ends January 26, 2027/],
    ["unpaid", { live: live(), unpaid: { amountCents: 4999, planName: gold.name, since: day }, ended: null }, /didn't go through.*\$49\.99/],
    ["ended", { live: null, unpaid: null, ended: { plan: gold, at: day } }, /Your plan ended January 26, 2027/],
  ];
  it.each(cases)("%s", (_name, state, words) => {
    const { container } = render(<MemberNotice {...state} />);
    expect(container.textContent).toMatch(words);
  });

  it("nothing for a new visitor", () => {
    expect(render(<MemberNotice live={null} unpaid={null} ended={null} />).container).toBeEmptyDOMElement();
  });
});

describe("the summary", () => {
  const quote = { plan: gold, discount: offer, codeError: null, todayCents: 3999, monthlyCents: 4999, nextPayment: day };

  it("adds up", () => {
    render(<Summary plan={gold} discs={[]} lines={quoteLines(quote)} />);
    const values = screen.getAllByRole("definition").map((node) => node.textContent);
    expect(values).toEqual(["$49.99", "-$10.00", "$39.99", "$49.99"]);
    expect(screen.getByText("Then each month, from January 26, 2027")).toBeInTheDocument();
  });

  it("keeps a refused code in the field, open, with the reason", () => {
    render(<CodeForm quote={{ ...quote, discount: null, codeError: "You already used that code." }} tried="20OFF" />);
    const field = screen.getByLabelText(/Discount code/);
    expect(field).toHaveValue("20OFF");
    expect(field).toHaveAccessibleDescription("You already used that code.");
    expect(field).toBeInvalid();
  });
});

describe("the pay button", () => {
  const props = { gateway: "preview" as const, card: null, label: "Pay $49.99 and start", busyLabel: "Starting your plan", doneHref: "/subscribe/welcome" };

  it("sends one payment for a double click, then goes on without a way back to it", async () => {
    let finish!: (answer: { ok: true; message: string }) => void;
    const pay = vi.fn(() => new Promise<{ ok: true; message: string }>((done) => { finish = done; }));
    render(<PayForm amountCents={3999} {...props} pay={pay} />);
    const form = screen.getByRole("button", { name: props.label }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(pay).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button")).toHaveTextContent("Starting your plan");
    await act(async () => finish({ ok: true, message: "" }));
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/subscribe/welcome");
  });

  it("has no button while payments are off", () => {
    render(<PayForm amountCents={3999} {...props} gateway="off" pay={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Payments are not available right now")).toBeInTheDocument();
  });

  it("says why it failed and lets you try again", async () => {
    const pay = vi.fn().mockResolvedValueOnce({ ok: false, error: "Your card was declined.", reason: "declined" }).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true, message: "" });
    render(<PayForm amountCents={3999} {...props} pay={pay} />);
    const press = () => fireEvent.click(screen.getByRole("button", { name: props.label }));
    press();
    expect(await screen.findByText("Your card was declined.")).toBeInTheDocument();
    press();
    expect(await screen.findByText(/no answer.*You won't pay twice/)).toBeInTheDocument();
    press();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
  });

  it("loads the new amount when the price on the page is out of date", async () => {
    render(<PayForm amountCents={3999} {...props} pay={vi.fn().mockResolvedValue({ ok: false, error: "The price changed.", reload: true })} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("offers the saved card first", () => {
    const card = { id: "c", brand: "visa", last4: "4242", expMonth: 4, expYear: 2030 } as never;
    render(<PayForm amountCents={3999} {...props} gateway="stripe" card={card} pay={vi.fn()} />);
    expect(screen.getByText("Visa ending in 4242")).toBeInTheDocument();
    expect(screen.getByText("Expires 04/30")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use another card" })).toBeEnabled();
  });
});
