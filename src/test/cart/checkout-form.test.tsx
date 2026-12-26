import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useImperativeHandle, type Ref } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import type { AddressRecord } from "@/lib/account/addresses";
import type { CheckoutInput, CheckoutResult } from "@/lib/checkout/service";
import type { DiscView } from "@/lib/queue/disc-view";

const { router, card, bank } = vi.hoisted(() => ({ router: { replace: vi.fn() }, card: { token: vi.fn() }, bank: { confirm: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));
vi.mock("@/components/commerce/CardFields", () => ({
  CardFields: ({ ref }: { ref: Ref<unknown> }) => {
    useImperativeHandle(ref, () => ({ token: card.token }));
    return <p>Card fields</p>;
  },
}));
// The real payWithBank, with a bank that answers at once.
vi.mock("@/components/commerce/stripe-browser", () => ({
  async payWithBank(send: (token: string | null) => Promise<CheckoutResult>, token: string | null = null) {
    const first = await send(token);
    if (first.ok || !first.clientSecret) return first;
    return (await bank.confirm(first.clientSecret)) ? send(null) : { ok: false, error: "Your bank didn't confirm this payment." };
  },
}));

const cart: DiscView[] = Array.from({ length: 6 }, (_, i) => ({ discId: `d${i}`, slug: `f${i}`, name: `Film ${i}`, discLabel: null, format: "4K UHD", posterKey: null, posterColor: null, state: "ready", releaseDay: null }));
const home: AddressRecord = { id: "a", kind: "shipping", fullName: "Ada Lindqvist", line1: "2240 N Farwell Ave", line2: null, city: "Milwaukee", region: "WI", postalCode: "53202", country: "US", phone: null };
const place = vi.fn<(input: CheckoutInput) => Promise<CheckoutResult>>();

const show = (more: Partial<Parameters<typeof CheckoutForm>[0]> = {}) =>
  render(<CheckoutForm orderKey="key-1" cart={cart} order={{ slot: 1, size: 6, fewest: 6 }} priorityCents={499} name="Ada" email="ada@example.com" shipping={home} billing={{ ...home, kind: "billing" }} payment={{ card: { brand: "visa", last4: "4242" } }} place={place} {...more} />);
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Place order 1" }));
const accept = () => fireEvent.click(screen.getByRole("checkbox", { name: /I accept/ }));

beforeEach(() => {
  vi.resetAllMocks();
  place.mockResolvedValue({ ok: true, orderId: "o1" });
});

describe("checkout", () => {
  it("places the order with the saved address in one go", async () => {
    show();
    expect(screen.getByText("$0.00 today")).toBeTruthy();
    expect(screen.getByText("Preview: no real orders or payments")).toBeTruthy();
    accept();
    submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/checkout/placed/o1"));
    expect(place).toHaveBeenCalledWith(expect.objectContaining({ key: "key-1", discIds: cart.map((disc) => disc.discId), service: "ground", shownCents: 0, billing: null, termsAccepted: true, shipping: expect.objectContaining({ fullName: "Ada Lindqvist", region: "WI" }) }));
  });

  it("offers no Priority Mail while payments are off, unless this box has it already", () => {
    const { unmount } = show({ payment: null, paymentsOff: true });
    expect(screen.getByRole("radio", { name: /Priority Mail/ })).toHaveProperty("disabled", true);
    expect(screen.getByText("Not available right now")).toBeTruthy();
    unmount();
    show({ payment: null, paymentsOff: true, priorityCents: 0 });
    expect(screen.getByRole("radio", { name: /Priority Mail/ })).toHaveProperty("disabled", false);
  });

  it("marks wrong fields, puts the cursor there and keeps what was typed", async () => {
    place.mockResolvedValue({ ok: false, error: "Check the marked fields.", errors: { shipping: { city: "Enter the city." }, terms: "Accept the terms to place your order." } });
    show();
    fireEvent.change(screen.getByLabelText("City"), { target: { value: " " } });
    fireEvent.change(screen.getByLabelText("Note for this order (optional)"), { target: { value: "Ring twice" } });
    submit();
    expect(await screen.findByText("Enter the city.")).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText("City")).toHaveFocus());
    expect((screen.getByLabelText("Note for this order (optional)") as HTMLTextAreaElement).value).toBe("Ring twice");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("asks for a billing address only when it is another one", async () => {
    show();
    expect(screen.queryByText("Billing address")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "My billing address is the same" }));
    fireEvent.change(screen.getAllByLabelText("City")[1]!, { target: { value: "Madison" } });
    submit();
    await waitFor(() => expect(place).toHaveBeenCalled());
    expect(place.mock.calls[0]![0].billing).toMatchObject({ city: "Madison" });
  });

  it("says the total when it changes, and goes to the message when no field is wrong", async () => {
    place.mockResolvedValue({ ok: false, error: "Your cart changed.", code: "cart_changed" });
    show();
    fireEvent.click(screen.getByRole("radio", { name: /Priority/ }));
    expect(screen.getByRole("status")).toHaveTextContent("$4.99 today");
    fireEvent.click(screen.getByRole("radio", { name: /Ground/ }));
    submit();
    await waitFor(() => expect(screen.getByText("Your cart changed.").closest(".ck-problem")).toHaveFocus());
  });

  it("charges Priority Mail to the saved card, and says so first", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: /Priority Mail/ }));
    expect(screen.getByText("$4.99 today")).toBeTruthy();
    expect(screen.getByText("We charge $4.99 to your Visa ending in 4242.")).toBeTruthy();
  });

  it("a declined card: the message, another card, and the same key again", async () => {
    place.mockResolvedValueOnce({ ok: false, error: "Your card was declined.", code: "declined" });
    card.token.mockResolvedValue({ ok: true, token: "ctoken_1" });
    show();
    fireEvent.click(screen.getByRole("radio", { name: /Priority Mail/ }));
    submit();
    expect(await screen.findByText("Your card was declined.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Use another card" }).at(-1)!);
    expect(screen.getByText("Card fields")).toBeTruthy();
    submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(card.token).toHaveBeenCalledOnce();
    expect(place.mock.calls.map(([input]) => input.cardToken)).toEqual([null, "ctoken_1"]);
    expect(place.mock.calls.map(([input]) => input.key)).toEqual(["key-1", "key-1"]);
    expect(place.mock.calls.map(([input]) => input.shownCents), "the server gets the price this page said").toEqual([499, 499]);
  });

  it("no card yet: a card that can't be read stops the order", async () => {
    card.token.mockResolvedValue({ ok: false, error: "Your card number is incomplete." });
    show({ payment: { card: null } });
    fireEvent.click(screen.getByRole("radio", { name: /Priority Mail/ }));
    submit();
    expect(await screen.findByText("Your card number is incomplete.")).toBeTruthy();
    expect(place).not.toHaveBeenCalled();
  });

  it("a bank that asks: the order goes out again after the yes, and not after a no", async () => {
    place.mockResolvedValue({ ok: false, error: "Your bank wants you to confirm this payment.", code: "confirm", clientSecret: "secret" });
    bank.confirm.mockResolvedValueOnce(false);
    show();
    submit();
    expect(await screen.findByText("Your bank didn't confirm this payment.")).toBeTruthy();
    expect(place).toHaveBeenCalledTimes(1);
    bank.confirm.mockResolvedValueOnce(true);
    place.mockResolvedValueOnce({ ok: false, error: "", code: "confirm", clientSecret: "secret" }).mockResolvedValueOnce({ ok: true, orderId: "o2" });
    submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/checkout/placed/o2"));
  });

  it("a disc that just went: the way back to the order", async () => {
    place.mockResolvedValue({ ok: false, error: "Heat on 4K UHD just went out of stock. Swap it for another disc to place this order.", code: "out_of_stock" });
    show();
    submit();
    expect((await screen.findByRole("link", { name: "Open your order" })).getAttribute("href")).toBe("/cart");
  });

  it("no answer from the server: nothing is lost and the button works again", async () => {
    place.mockRejectedValueOnce(new Error("offline"));
    show();
    submit();
    expect(await screen.findByText(/You won't get two orders/)).toBeTruthy();
    submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
  });

  it("without a card processor it asks for no card, and a paid box costs nothing more", () => {
    show({ payment: null, priorityCents: 0 });
    fireEvent.click(screen.getByRole("radio", { name: /Priority Mail/ }));
    expect(screen.getByText("Paid for this box")).toBeTruthy();
    expect(screen.getByText("$0.00 today")).toBeTruthy();
    expect(screen.queryByText("Card for Priority Mail")).toBeNull();
  });
});
