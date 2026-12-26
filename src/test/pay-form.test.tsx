import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useImperativeHandle, type Ref } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PayForm } from "@/components/plans/PayForm";

const { router, card, nextAction } = vi.hoisted(() => ({ router: { replace: vi.fn(), refresh: vi.fn() }, card: { save: vi.fn(), token: vi.fn() }, nextAction: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));
vi.mock("@/lib/payments/card-actions", () => ({ readStripeKeyAction: async () => "pk_test_notarealkey" }));
vi.mock("@stripe/stripe-js", () => ({ loadStripe: async () => ({ handleNextAction: nextAction }) }));
vi.mock("@/components/commerce/CardFields", () => ({
  CardFields: ({ ref, amountCents, onReady }: { ref: Ref<unknown>; amountCents: number; onReady: (ready: boolean) => void }) => {
    useImperativeHandle(ref, () => card);
    useEffect(() => onReady(true), [onReady]);
    return <p>Card fields for {amountCents}</p>;
  },
}));

const saved = { id: "c", brand: "visa", last4: "4242", expMonth: 4, expYear: 2030, isDefault: true };
const pay = vi.fn();
const show = (more = {}) => render(<PayForm gateway="stripe" card={null} amountCents={4999} pay={pay} label="Pay $49.99 and start" busyLabel="Starting" doneHref="/subscribe/welcome" {...more} />);
const press = () => fireEvent.click(screen.getByRole("button", { name: "Pay $49.99 and start" }));

beforeEach(() => {
  vi.resetAllMocks();
  pay.mockResolvedValue({ ok: true, message: "" });
});

describe("paying with a typed card", () => {
  it("sends the card with the payment, and doesn't save it separately", async () => {
    card.token.mockResolvedValue({ ok: true, token: "ctoken_1" });
    show();
    press();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/subscribe/welcome"));
    expect(pay.mock.calls).toEqual([["ctoken_1"]]);
    expect(card.save).not.toHaveBeenCalled();
  });

  it("asks the bank once, then sends the same payment without the card", async () => {
    card.token.mockResolvedValue({ ok: true, token: "ctoken_1" });
    pay.mockResolvedValueOnce({ ok: false, error: "", reason: "confirm", clientSecret: "secret" });
    nextAction.mockResolvedValue({ paymentIntent: { status: "succeeded" } });
    show();
    press();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(nextAction).toHaveBeenCalledOnce();
    expect(pay.mock.calls).toEqual([["ctoken_1"], [null]]);
  });

  it("keeps the fields after a no, and reads the card again for the next try", async () => {
    card.token.mockResolvedValueOnce({ ok: true, token: "ctoken_1" }).mockResolvedValueOnce({ ok: true, token: "ctoken_2" });
    pay.mockResolvedValueOnce({ ok: false, error: "Your card was declined.", reason: "declined" });
    show();
    press();
    expect(await screen.findByText("Your card was declined.")).toBeInTheDocument();
    expect(screen.getByText("Card fields for 4999")).toBeInTheDocument();
    press();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(pay.mock.calls).toEqual([["ctoken_1"], ["ctoken_2"]]);
  });

  it("sends nothing when the card can't be read", async () => {
    card.token.mockResolvedValue({ ok: false, error: "Your card number is incomplete." });
    show();
    press();
    expect(await screen.findByText("Your card number is incomplete.")).toBeInTheDocument();
    expect(pay).not.toHaveBeenCalled();
  });

  it("only saves the card for a free first month", async () => {
    card.save.mockResolvedValue({ ok: true });
    show({ amountCents: 0 });
    press();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(card.token).not.toHaveBeenCalled();
    expect(pay.mock.calls).toEqual([[null]]);
  });
});

it("a saved card pays without a token, and asks for another card when it is declined", async () => {
  pay.mockResolvedValueOnce({ ok: false, error: "Your card was declined.", reason: "declined" });
  show({ card: saved });
  press();
  expect(await screen.findByText("Card fields for 4999")).toBeInTheDocument();
  expect(pay.mock.calls).toEqual([[null]]);
  expect(screen.queryByRole("button", { name: /Use Visa/ }), "not the refused card again").toBeNull();
});
