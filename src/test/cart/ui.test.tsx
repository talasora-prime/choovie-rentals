import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_MEMBER_ID, setCartMemberForTests } from "@/lib/cart/member";
import { addCartLine } from "@/lib/cart/service";
import { MemoryRentalStore, setRentalStoreForTests } from "@/lib/cart/store";
import { STRIPE_TEST_NOT_CONFIGURED } from "@/lib/checkout/types";

const refresh = vi.fn();
const replace = vi.fn();
const priorityProps = vi.hoisted(() => vi.fn());

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/cart/PriorityCard", () => ({
  PriorityCard: ({
    onDeclined,
    billing,
    delivery,
    autoFocus,
    paymentIntentId,
    idempotencyKey,
    agreed,
  }: {
    onDeclined?: () => void;
    billing?: { fullName?: string; line1?: string };
    delivery?: { fullName?: string; line1?: string };
    autoFocus?: boolean;
    paymentIntentId?: string;
    idempotencyKey?: string;
    agreed?: boolean;
  }) => {
    priorityProps({ autoFocus, paymentIntentId, idempotencyKey, agreed });
    return (
      <section>
        <p>Test card</p>
        <p>Card billing {billing?.fullName}</p>
        <p>Card delivery {delivery?.line1}</p>
        <p>Intent {paymentIntentId}</p>
        <p>Terms {agreed ? "accepted" : "missing"}</p>
        <button type="button" onClick={() => onDeclined?.()}>
          Simulate decline
        </button>
      </section>
    );
  },
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
  useRouter: () => ({ refresh, replace }),
}));

import CartPage from "@/app/cart/page";
import CheckoutPage from "@/app/checkout/page";
import CheckoutReturnPage from "@/app/checkout/return/page";

let rental: MemoryRentalStore;

beforeEach(() => {
  rental = new MemoryRentalStore();
  setRentalStoreForTests(rental);
  setCartMemberForTests(FIXTURE_MEMBER_ID);
  refresh.mockClear();
  replace.mockClear();
  priorityProps.mockClear();
});

const billing = {
  "Billing first name": "Ada",
  "Billing last name": "Lovelace",
  "Billing email": "ada@example.com",
  "Billing address": "1 Analytical Engine",
  "Billing city": "Milwaukee",
  "Billing state": "WI",
  "Billing ZIP code": "53202",
  Phone: "(608) 555-0192",
};

const delivery = {
  "Delivery first name": "Grace",
  "Delivery last name": "Hopper",
  "Delivery email": "grace@example.com",
  "Delivery address": "2 Compiler Way",
  "Delivery city": "Milwaukee",
  "Delivery state": "WI",
  "Delivery ZIP code": "53203",
};

function billingGroup() {
  return within(screen.getByRole("group", { name: "Billing" }));
}

function deliveryGroup() {
  return within(screen.getByRole("group", { name: "Delivery" }));
}

function fillFields(group: ReturnType<typeof within>, fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(group.getByLabelText(label), { target: { value } });
  }
}

function fillBilling() {
  fillFields(billingGroup(), billing);
}

function fillCheckout() {
  fillBilling();
  fireEvent.click(screen.getByRole("checkbox", { name: "Ship to a different address?" }));
  fillFields(deliveryGroup(), delivery);
  fireEvent.change(screen.getByLabelText("Order notes (optional)"), { target: { value: "Gate code 12" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /terms and conditions/i }));
}

describe("cart page", () => {
  it("shows the empty copy and returns to the movies catalog", async () => {
    render(await CartPage());
    expect(screen.getByRole("heading", { name: "Your Rental Cart is Empty" })).toBeInTheDocument();
    expect(screen.getByText("Explore Movies and Shows to find your next watch.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Explore Movies" })).toHaveAttribute("href", "/product-type/movies");
    expect(screen.getByRole("link", { name: "Explore Shows" })).toHaveAttribute("href", "/product-type/tv-shows");
    expect(screen.getByText("All")).toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("reviews discs, keeps the format, and removes one line", async () => {
    const dvd = await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "signal", format: "Blu-Ray + Blu-Ray 3D" }, rental);
    const { container } = render(await CartPage());

    expect(screen.getByRole("link", { name: "Paper Moons" })).toHaveAttribute("href", "/product/paper-moons");
    expect(screen.getByText("DVD")).toBeInTheDocument();
    expect(screen.getByText("Blu-Ray + Blu-Ray 3D")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "All Items" })).toHaveTextContent("2");
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    expect(screen.getByText("Ground shipping is free. Disc rentals stay $0.00.")).toBeInTheDocument();
    expect(screen.getByText("256-bit Encrypted")).toBeInTheDocument();
    expect(screen.queryByText("Billed monthly until canceled")).not.toBeInTheDocument();
    expect(screen.queryByText(/Cancel anytime/)).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(container.innerHTML).toContain("sm:grid-cols-[4.5rem_minmax(0,1fr)_5.5rem_auto]");
    expect(container.innerHTML).not.toMatch(/animate-|@keyframes/);

    const remove = screen.getByRole("button", { name: "Remove Paper Moons, DVD" });
    remove.focus();
    expect(remove).toHaveFocus();

    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, count: 1 }) }));
    vi.stubGlobal("fetch", fetchMock);
    fireEvent.click(remove);
    expect(screen.getByRole("button", { name: "Remove Paper Moons, DVD" })).toHaveTextContent("Removing…");
    await screen.findByRole("button", { name: "Remove Paper Moons, DVD" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cart",
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ lineId: dvd.id }) }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("tells the shopper when the cart update finishes, and does not stack messages", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "made", format: "Blu-Ray" }, rental);
    let release: (value: { ok: boolean; json: () => Promise<unknown> }) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise<{ ok: boolean; json: () => Promise<unknown> }>((resolve) => {
          release = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(await CartPage());
    const button = screen.getByRole("button", { name: "Update cart" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Updating cart…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Updating cart…" })).toHaveAttribute("aria-busy", "true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    release({ ok: true, json: async () => ({ count: 1 }) });
    expect(await screen.findByRole("status")).toHaveTextContent("Cart updated.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Update cart" })).toBeEnabled();

    fetchMock.mockImplementationOnce(async () => ({ ok: false, json: async () => ({ error: "nope" }) }));
    fireEvent.click(screen.getByRole("button", { name: "Update cart" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The cart could not be updated. Try again.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows an error and leaves the line when removal fails", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "made", format: "Blu-Ray" }, rental);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ error: "That disc could not be removed. Try again." }) })),
    );
    render(await CartPage());
    fireEvent.click(screen.getByRole("button", { name: "Remove Made, Blu-Ray" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That disc could not be removed. Try again.");
    expect(screen.getByText("Blu-Ray")).toBeInTheDocument();
  });
});

describe("checkout page", () => {
  it("renders checkout when crypto.randomUUID is missing", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    const randomUUID = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: undefined });
    try {
      render(await CheckoutPage());
      expect(screen.getByRole("heading", { name: "Checkout" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Place order" })).toBeInTheDocument();
    } finally {
      Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: randomUUID });
    }
  });

  it("sends an empty checkout back to the cart", async () => {
    render(await CheckoutPage());
    expect(screen.getByRole("heading", { name: "Checkout" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your Rental Cart is Empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to cart" })).toHaveAttribute("href", "/cart");
  });

  it("offers ground at $0.00 and priority at the inspected label", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    const { container } = render(await CheckoutPage());
    expect(screen.getByRole("radio", { name: /USPS Ground Advantage/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /USPS Priority Mail/ })).not.toBeChecked();
    expect(screen.getByText("+$4.99")).toBeInTheDocument();
    expect(screen.queryByText("$4.99")).not.toBeInTheDocument();
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    expect(screen.getByText("Ground shipping is free. Disc rentals stay $0.00.")).toBeInTheDocument();
    expect(screen.getByText("256-bit Encrypted")).toBeInTheDocument();
    expect(screen.queryByText("Billed monthly until canceled")).not.toBeInTheDocument();
    expect(screen.queryByText(/Cancel anytime/)).not.toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/animate-|@keyframes/);
    const focusable = container.querySelectorAll("input, button, a, select, textarea");
    expect(focusable.length).toBeGreaterThan(10);
    for (const element of focusable) expect(element.getAttribute("tabindex")).not.toBe("-1");
  });

  it("keeps billing and delivery when priority is blocked, then places one free order", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    const calls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: { body: string }) => {
        const payload = JSON.parse(init.body) as { idempotencyKey: string; shippingMethod: string };
        calls.push(payload);
        if (payload.shippingMethod === "priority") {
          return Promise.resolve({
            ok: false,
            json: async () => ({ error: STRIPE_TEST_NOT_CONFIGURED, code: "stripe_test_not_configured" }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            replayed: calls.filter((call) => (call as { shippingMethod: string }).shippingMethod === "ground").length > 1,
            order: {
              id: "order-1",
              shipped: false,
              emailSent: false,
              totalCents: 0,
            },
          }),
        });
      }),
    );

    render(await CheckoutPage());
    fillCheckout();
    fireEvent.click(screen.getByRole("radio", { name: /USPS Priority Mail/ }));
    expect(screen.getByText(/\$4\.99 in Stripe test mode/)).toBeInTheDocument();
    expect(
      screen.getByText("Priority shipping is a one-time $4.99 Stripe test charge. Rental lines stay $0.00."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Billed monthly until canceled")).not.toBeInTheDocument();
    expect(screen.queryByText(/Cancel anytime/)).not.toBeInTheDocument();
    expect(screen.getByText("$4.99")).toBeInTheDocument();
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(STRIPE_TEST_NOT_CONFIGURED);
    expect(billingGroup().getByLabelText("Billing first name")).toHaveValue("Ada");
    expect(billingGroup().getByLabelText("Billing last name")).toHaveValue("Lovelace");
    expect(deliveryGroup().getByLabelText("Delivery first name")).toHaveValue("Grace");
    expect(deliveryGroup().getByLabelText("Delivery last name")).toHaveValue("Hopper");
    expect(billingGroup().getByLabelText("Phone")).toHaveValue("(608) 555-0192");
    expect(billingGroup().getByLabelText("Billing address")).toHaveValue("1 Analytical Engine");
    expect(deliveryGroup().getByLabelText("Delivery address")).toHaveValue("2 Compiler Way");
    expect(screen.queryByLabelText("Billing address")).toBeInTheDocument();
    expect(screen.queryByLabelText("Delivery email")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /USPS Ground Advantage/ }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    const confirmed = await screen.findByRole("status");
    expect(confirmed).toHaveTextContent("Order placed.");
    expect(confirmed).toHaveTextContent("Order order-1");
    expect(confirmed).toHaveTextContent("These discs have not been shipped.");
    expect(confirmed).toHaveTextContent("No email was sent.");
    await waitFor(() => expect(confirmed).toHaveFocus());
    expect(screen.getByLabelText("Billing first name")).toHaveValue("Ada");
    expect(screen.getByLabelText("Delivery first name")).toHaveValue("Grace");
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    const keys = calls.map((call) => (call as { idempotencyKey: string }).idempotencyKey);
    expect(new Set(keys).size).toBe(1);
    expect(calls.map((call) => (call as { shippingMethod: string }).shippingMethod)).toEqual(["priority", "ground"]);
    const groundPayload = calls[1] as {
      billing: { fullName: string; phone: string };
      delivery: { fullName: string };
      notes: string;
      termsAccepted: boolean;
    };
    expect(groundPayload.billing.fullName).toBe("Ada Lovelace");
    expect(groundPayload.billing.phone).toBe("(608) 555-0192");
    expect(groundPayload.delivery.fullName).toBe("Grace Hopper");
    expect(groundPayload.notes).toBe("Gate code 12");
    expect(groundPayload.termsAccepted).toBe(true);
  });

  it("ships to the billing address until a different delivery address is opened", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    const calls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: { body: string }) => {
        calls.push(JSON.parse(init.body));
        return Promise.resolve({
          ok: true,
          json: async () => ({ order: { id: "order-same", shipped: false, emailSent: false, totalCents: 0 } }),
        });
      }),
    );
    render(await CheckoutPage());
    expect(screen.queryByRole("group", { name: "Delivery" })).not.toBeInTheDocument();
    fillBilling();
    fireEvent.click(screen.getByRole("checkbox", { name: /terms and conditions/i }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Order placed.");
    const payload = calls[0] as { billing: { fullName: string; line1: string; phone: string }; delivery: { fullName: string; line1: string; phone: string } };
    expect(payload.delivery).toEqual(payload.billing);
    expect(payload.billing.fullName).toBe("Ada Lovelace");
    expect(payload.billing.phone).toBe("(608) 555-0192");
  });

  it("shows loading text and ignores a second submit while the first is in flight", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    let release: (value: { ok: boolean; json: () => Promise<unknown> }) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(await CheckoutPage());
    fillCheckout();
    const button = screen.getByRole("button", { name: "Place order" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Placing order…" })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release({
      ok: true,
      json: async () => ({ order: { id: "order-2", shipped: false, emailSent: false, totalCents: 0 } }),
    });
    expect(await screen.findByRole("status")).toHaveTextContent("No email was sent.");
  });

  it("opens the Stripe card element instead of raw card fields", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ code: "payment_required", clientSecret: "secret", paymentIntentId: "pi_test", error: "Confirm the test card" }),
      })),
    );
    render(await CheckoutPage());
    fillCheckout();
    fireEvent.click(screen.getByRole("radio", { name: /USPS Priority Mail/ }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText("Test card")).toBeInTheDocument();
    expect(priorityProps).toHaveBeenLastCalledWith(expect.objectContaining({ autoFocus: false, paymentIntentId: "pi_test" }));
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
  });

  it("keeps both addresses after a decline and blanks only the card", async () => {
    await addCartLine({ memberId: FIXTURE_MEMBER_ID, slug: "paper-moons", format: "DVD" }, rental);
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ code: "payment_required", clientSecret: "secret", paymentIntentId: "pi_test", error: "Confirm the test card" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(await CheckoutPage());
    fillCheckout();
    fireEvent.change(billingGroup().getByLabelText("Billing address"), { target: { value: "9 Billing Lane" } });
    expect(deliveryGroup().getByLabelText("Delivery address")).toHaveValue("2 Compiler Way");
    fireEvent.click(screen.getByRole("radio", { name: /USPS Priority Mail/ }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByText("Card billing Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Card delivery 2 Compiler Way")).toBeInTheDocument();
    const opened = priorityProps.mock.calls.at(-1)?.[0] as { idempotencyKey: string };
    fireEvent.click(screen.getByRole("button", { name: "Simulate decline" }));
    const declined = await screen.findByRole("alert");
    expect(declined).toHaveTextContent("Your card was declined.");
    expect(declined).toHaveTextContent("No charge was made, and no order was created.");
    await waitFor(() => expect(declined).toHaveFocus());
    expect(screen.getByText("256-bit Encrypted")).toBeInTheDocument();
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Intent pi_test")).toBeInTheDocument();
    expect(screen.getByText("Terms accepted")).toBeInTheDocument();
    expect(priorityProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ autoFocus: true, paymentIntentId: "pi_test", idempotencyKey: opened.idempotencyKey, agreed: true }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("radio", { name: /USPS Priority Mail/ })).toBeChecked();
    expect(screen.getByLabelText("Order notes (optional)")).toHaveValue("Gate code 12");
    expect(billingGroup().getByLabelText("Billing address")).toHaveValue("9 Billing Lane");
    expect(deliveryGroup().getByLabelText("Delivery address")).toHaveValue("2 Compiler Way");
    fireEvent.click(screen.getByRole("button", { name: "Simulate decline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your card was declined.");
    expect(screen.getByText("Intent pi_test")).toBeInTheDocument();
    expect(billingGroup().getByLabelText("Billing email")).toHaveValue("ada@example.com");
    expect(deliveryGroup().getByLabelText("Delivery email")).toHaveValue("grace@example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reloads the same order confirmation and ignores another member's id", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const address = {
      fullName: "Ada Lovelace",
      email: "ada@example.com",
      line1: "1 Analytical Engine",
      line2: "",
      city: "Milwaukee",
      region: "WI",
      postalCode: "53202",
      country: "United States",
      phone: "(608) 555-0192",
    };
    await rental.saveOrder({
      kind: "rental",
      id,
      memberId: FIXTURE_MEMBER_ID,
      idempotencyKey: "reload-key",
      lines: [],
      shippingMethod: "ground",
      shippingCents: 0,
      totalCents: 0,
      status: "placed",
      shipped: false,
      emailSent: false,
      billing: address,
      delivery: address,
      createdAt: new Date().toISOString(),
    });
    render(await CheckoutPage({ searchParams: Promise.resolve({ order: id }) }));
    const confirmed = await screen.findByRole("status");
    expect(confirmed).toHaveTextContent("Order placed.");
    expect(confirmed).toHaveTextContent(`Order ${id}`);
    await waitFor(() => expect(confirmed).toHaveFocus());
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    expect(screen.queryByText(/dispatched/i)).not.toBeInTheDocument();

    const otherId = "22222222-2222-4222-8222-222222222222";
    await rental.saveOrder({
      kind: "rental",
      id: otherId,
      memberId: "other-member",
      idempotencyKey: "other-key",
      lines: [],
      shippingMethod: "ground",
      shippingCents: 0,
      totalCents: 0,
      status: "placed",
      shipped: false,
      emailSent: false,
      billing: address,
      delivery: address,
      createdAt: new Date().toISOString(),
    });
    render(await CheckoutPage({ searchParams: Promise.resolve({ order: otherId }) }));
    expect(screen.getAllByRole("heading", { name: "Your Rental Cart is Empty" }).length).toBeGreaterThan(0);
  });
});

describe("checkout return", () => {
  function returnUrl(search: string) {
    window.history.pushState({}, "", `/checkout/return${search}`);
  }

  it("posts the payment intent and accepted terms after a succeeded redirect", async () => {
    returnUrl("?payment_intent=pi_3ds&redirect_status=succeeded");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ order: { id: "11111111-1111-4111-8111-111111111111" } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutReturnPage />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/checkout/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ paymentIntentId: "pi_3ds", termsAccepted: true }),
      }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/checkout?order=11111111-1111-4111-8111-111111111111"));
  });

  it("does not confirm a failed redirect", async () => {
    returnUrl("?payment_intent=pi_3ds&redirect_status=failed");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutReturnPage />);
    expect(await screen.findByText("The card was not charged. Your cart and address are unchanged.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not confirm when the payment intent is missing", async () => {
    returnUrl("?redirect_status=succeeded");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<CheckoutReturnPage />);
    expect(await screen.findByText("The payment could not be found.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
