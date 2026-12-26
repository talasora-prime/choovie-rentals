import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CartBoard } from "@/components/cart/CartBoard";
import { ToastProvider } from "@/components/ui/Toast";
import type { DiscView } from "@/lib/queue/disc-view";

const { router, actions } = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn() },
  actions: { fillOrderAction: vi.fn(), moveBackAction: vi.fn(), putBackAction: vi.fn() },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));
vi.mock("@/lib/cart/actions", () => actions);

const many = (count: number, more: Partial<DiscView> = {}): DiscView[] =>
  Array.from({ length: count }, (_, i) => ({ discId: `d${i + 1}`, slug: `film-${i + 1}`, name: `Film ${i + 1}`, discLabel: null, format: "DVD", posterKey: null, posterColor: null, state: "ready", releaseDay: null, ...more }));
const show = (cart: DiscView[], more: Partial<Parameters<typeof CartBoard>[0]> = {}) =>
  render(<ToastProvider><CartBoard cart={cart} order={{ slot: 1, size: 6, fewest: 6 }} waiting={0} status={{ canOrder: true, notice: null }} shelf={[]} {...more} /></ToastProvider>);
const checkout = () => screen.queryByRole("link", { name: "Go to checkout" });

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});

describe("the cart", () => {
  it("goes to checkout when the order is full", () => {
    show(many(6));
    expect(checkout()?.getAttribute("href")).toBe("/checkout");
    expect(screen.getByText("$0.00 today")).toBeTruthy();
  });

  it("says how many are missing and fills them from the queue", async () => {
    show(many(4), { waiting: 9 });
    expect(screen.getByText("Order 1 needs 6 discs. Add 2 more.")).toBeTruthy();
    expect(checkout()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fill the rest from my queue" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.fillOrderAction).toHaveBeenCalledOnce();
  });

  it("offers discs in stock when the queue can't complete the order", async () => {
    show(many(5), { shelf: many(7).slice(6) });
    fireEvent.click(screen.getByRole("button", { name: "Add Film 7 to your order" }));
    await waitFor(() => expect(actions.putBackAction).toHaveBeenCalledWith("d7"));
    expect(screen.getByRole("link", { name: "Add discs" })).toBeTruthy();
  });

  it("moves a disc back to the queue, with undo", async () => {
    show(many(6));
    fireEvent.click(screen.getByRole("button", { name: "Back to queue: Film 2" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(actions.moveBackAction).toHaveBeenCalledWith("d2");
    await waitFor(() => expect(actions.putBackAction).toHaveBeenCalledWith("d2"));
  });

  it("gives the focus to the next disc when one goes back, and says the count when one comes in", async () => {
    const { rerender } = show(many(6));
    const now = (cart: DiscView[]) => rerender(<ToastProvider><CartBoard cart={cart} order={{ slot: 1, size: 6, fewest: 6 }} waiting={0} status={{ canOrder: true, notice: null }} shelf={[]} /></ToastProvider>);
    const back = (n: number) => screen.getByRole("button", { name: `Back to queue: Film ${n}` });
    router.refresh.mockImplementationOnce(() => now(many(6).filter((disc) => disc.discId !== "d2")));
    back(2).focus();
    fireEvent.click(back(2));
    await waitFor(() => expect(back(3)).toHaveFocus());
    router.refresh.mockImplementationOnce(() => now(many(6)));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Film 2 is in your order again. Order 1 has 6 of 6 discs.")).toBeTruthy();
  });

  it("stops a disc that just went out of stock and moves it back in one step", async () => {
    const { container } = show([...many(5), { ...many(6)[5]!, state: "out" }]);
    expect(screen.getByText("Just went out of stock. Swap it for another disc.")).toBeTruthy();
    expect(screen.getByText("1 disc can't ship now")).toBeTruthy();
    expect(checkout()).toBeNull();
    expect(container.querySelectorAll(".ui-btn-primary")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Move it back to queue" }));
    expect(await screen.findByText("Film 6 moved back to your queue")).toBeTruthy();
    expect(actions.moveBackAction.mock.calls).toEqual([["d6"]]);
  });

  it("moves every disc that can't ship, and stops at the first refusal", async () => {
    show([...many(4), ...many(6).slice(4).map((disc) => ({ ...disc, state: "out" as const }))]);
    actions.moveBackAction.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "Not saved." });
    fireEvent.click(screen.getByRole("button", { name: "Move them back to queue" }));
    expect(await screen.findByText("Not saved.")).toBeTruthy();
    expect(actions.moveBackAction.mock.calls).toEqual([["d5"], ["d6"]]);
    expect(router.refresh).toHaveBeenCalled();
  });

  it("offers no checkout while the member has to wait", () => {
    show(many(6), { status: { canOrder: false, notice: { tone: "warn", title: "Plan paused", text: "You keep your queue.", action: { label: "Resume plan", href: "/my-account/subscriptions" } } } });
    expect(checkout()).toBeNull();
    expect(screen.getByRole("link", { name: "Resume plan" })).toBeTruthy();
  });

  it("says why it is empty and what is next", () => {
    const { unmount } = show([], { waiting: 9 });
    expect(screen.getByText("No discs in this order yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add 6 from your queue" })).toBeTruthy();
    unmount();
    show([]);
    expect(screen.getByRole("link", { name: "Browse movies" })).toBeTruthy();
  });

  it("tells when saving failed", async () => {
    actions.moveBackAction.mockRejectedValue(new Error("offline"));
    show(many(6));
    fireEvent.click(screen.getByRole("button", { name: "Back to queue: Film 1" }));
    expect(await screen.findByText(/We couldn't save that/)).toBeTruthy();
  });
});
