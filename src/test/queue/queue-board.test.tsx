import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueueBoard } from "@/components/queue/QueueBoard";
import type { QueueAnswer } from "@/components/queue/QueueProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { DiscView } from "@/lib/queue/disc-view";
import type { OrderStatus } from "@/lib/queue/status";

// jsdom has no modal dialogs and no animations.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
Element.prototype.animate ??= vi.fn();

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));
const router = { push, refresh };

const start = vi.fn(async (_ids: string[]) => ({ ok: true as boolean, error: "" }));
vi.mock("@/lib/cart/actions", () => ({ startOrderAction: (ids: string[]) => start(ids) }));

const save = vi.fn(async (_what: string, _id: string, _place?: number): Promise<QueueAnswer> => ({ ok: true, ids: [] }));
const swapped = vi.fn(async (id: string, to: string): Promise<QueueAnswer> => { ids = ids.map((one) => (one === id ? to : one)); return { ok: true, ids }; });
let ids: string[] = [];
vi.mock("@/components/queue/QueueProvider", () => ({
  useQueue: () => ({
    ready: false, ids: [],
    move: (id: string, place: number) => save("move", id, place),
    remove: (id: string) => save("remove", id),
    swap: (id: string, to: string) => swapped(id, to),
    add: (id: string, place?: number) => save("add", id, place),
  }),
}));

const disc = (n: number, more: Partial<DiscView> = {}): DiscView => ({
  discId: `d${n}`, slug: `film-${n}`, name: `Film ${n}`, discLabel: null, format: "4K UHD", posterKey: null, posterColor: null, state: "ready", releaseDay: null, ...more,
});
const many = (count: number, from = 1) => Array.from({ length: count }, (_, i) => disc(from + i));
const open: OrderStatus = { canOrder: true, notice: null };

function show(queue: DiscView[], more: Partial<Parameters<typeof QueueBoard>[0]> = {}) {
  ids = queue.map((one) => one.discId);
  save.mockImplementation(async (what, id, place) => {
    const rest = ids.filter((one) => one !== id);
    ids = what === "remove" ? rest : [...rest.slice(0, place ?? rest.length), id, ...rest.slice(place ?? rest.length)];
    return { ok: true, ids };
  });
  return render(<ToastProvider><QueueBoard queue={queue} next={{ slot: 1, size: 6, fewest: 6 }} status={open} placed={[]} boxes={[]} shelf={[]} formats={{}} {...more} /></ToastProvider>);
}
const list = () => screen.getByRole("list", { name: /Your queue/ });
const order = () => within(list()).getAllByRole("link").map((link) => link.textContent);
const box = () => within(screen.getByRole("region", { name: "Your next box" }));

beforeEach(() => vi.clearAllMocks());

describe("the Movie Queue", () => {
  it("splits the queue into order 1, order 2 and later, and shows the first two in the box", () => {
    show(many(14));
    expect(within(list()).getAllByRole("heading").map((head) => head.textContent)).toEqual(["Order 1", "Order 2", "Later"]);
    expect(within(list()).getByText("2 discs")).toBeTruthy();
    expect(box().getAllByTitle(/^Film/)).toHaveLength(12);
  });

  it("goes to checkout with exactly the discs of the next order", async () => {
    show(many(14));
    fireEvent.click(screen.getByRole("button", { name: "Place order 1 with these 6" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/checkout"));
    expect(start).toHaveBeenCalledWith(["d1", "d2", "d3", "d4", "d5", "d6"]);
  });

  it("changes the format of a disc in its place, says what that means, and undoes it", async () => {
    localStorage.removeItem("choovie-4k-told");
    const formats = { "film-2": [{ discId: "uhd2", format: "4K UHD" as const, inStock: true }, { discId: "d2", format: "DVD" as const, inStock: true }, { discId: "blu2", format: "Blu-Ray" as const, inStock: false }], "film-1": [{ discId: "d1", format: "4K UHD" as const, inStock: true }] };
    show([disc(1), disc(2, { format: "DVD" }), ...many(6, 3)], { formats });
    expect(screen.getAllByRole("button", { name: /Change format/ }), "one format: nothing to change").toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "DVD Change format of Film 2" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Film 2: which format?" }));
    expect(dialog.getAllByRole("listitem").map((row) => row.textContent)).toEqual([expect.stringMatching(/On the shelf. Needs a 4K player.*Choose/), expect.stringMatching(/In your queue/), expect.stringMatching(/All copies are out.*Choose/)]);
    fireEvent.click(dialog.getByRole("button", { name: "Choose 4K UHD" }));
    expect(await screen.findByText("Film 2 is now in your queue on 4K UHD. 4K UHD needs a 4K player")).toBeTruthy();
    expect(swapped).toHaveBeenCalledWith("d2", "uhd2");
    expect(order().slice(0, 3)).toEqual(["Film 1", "Film 2", "Film 3"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "4K UHD Change format of Film 2" }));
    expect(document.cookie).toContain("choovie-format=4k");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(swapped).toHaveBeenLastCalledWith("uhd2", "d2"));
    expect(await screen.findByRole("button", { name: "DVD Change format of Film 2" })).toBeTruthy();
    expect(document.cookie).not.toContain("choovie-format=4k");
  });

  it("skips discs that are out or not released, and says so", () => {
    show([disc(1, { state: "out" }), disc(2, { state: "soon", releaseDay: "2027-03-03" }), ...many(6, 3)]);
    expect(screen.getByText("Out of stock. We skip it until a copy comes back.")).toBeTruthy();
    expect(screen.getByText("Coming March 3, 2027. We skip it until then.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Place order 1 with these 6" })).toBeTruthy();
    expect(box().queryByTitle("Film 1")).toBeNull();
  });

  it("offers discs in stock when the order is short, and one tap completes it", async () => {
    show(many(5), { shelf: [disc(20), disc(21)] });
    expect(screen.getByText("Add 1 more disc to place order 1.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Place order/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add Film 20 to your queue" }));
    expect(await screen.findByRole("button", { name: "Place order 1 with these 6" })).toBeTruthy();
    expect(screen.queryByText("On the shelf now")).toBeNull();
  });

  it("moves a disc with the arrow keys, keeps the focus on it and says where it is", async () => {
    show(many(8));
    const grip = () => screen.getByRole("button", { name: /^Move Film 6, number/ });
    grip().focus();
    fireEvent.keyDown(grip(), { key: "ArrowDown" });
    expect(order().slice(5, 7)).toEqual(["Film 7", "Film 6"]);
    expect(document.activeElement).toBe(grip());
    expect(screen.getByText("Film 6 is now number 7 of 8, in order 2.")).toBeTruthy();
    await waitFor(() => expect(save).toHaveBeenCalledWith("move", "d6", 6));
  });

  it("has a list of places for everybody who does not drag", async () => {
    show(many(8));
    fireEvent.click(screen.getByRole("button", { name: /^Move Film 3, number/ }));
    fireEvent.click(await screen.findByRole("button", { name: "To the end" }));
    expect(order().at(-1)).toBe("Film 3");
    fireEvent.click(screen.getByRole("button", { name: "Move Film 3 to the top" }));
    expect(order()[0]).toBe("Film 3");
    expect(screen.getByRole("button", { name: /^Move Film 3, number 1 of 8/ })).toHaveFocus();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  });

  it("removes a disc and brings it back to its place", async () => {
    show(many(8));
    fireEvent.click(screen.getByRole("button", { name: "Remove Film 2" }));
    expect(order()).not.toContain("Film 2");
    await waitFor(() => expect(save).toHaveBeenCalledWith("remove", "d2"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(order().slice(0, 3)).toEqual(["Film 1", "Film 2", "Film 3"]));
    expect(save).toHaveBeenLastCalledWith("add", "d2", 1);
    expect(screen.getByRole("button", { name: /^Move Film 2, number 2 of 8/ })).toHaveFocus();
    expect(screen.getByText("Film 2 is back in your queue, number 2.")).toBeTruthy();
  });

  it("never drops the focus: after the last disc it is on the empty queue, after the last free place on the order button", async () => {
    const { unmount } = show(many(1));
    screen.getByRole("button", { name: "Remove Film 1" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Remove Film 1" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your queue is empty" })).toHaveFocus());
    unmount();
    show(many(5), { shelf: [disc(20), disc(21)] });
    screen.getByRole("button", { name: "Add Film 20 to your queue" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Add Film 20 to your queue" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Place order 1 with these 6" })).toHaveFocus());
  });

  it("puts the order back and says so when saving fails", async () => {
    show(many(8));
    save.mockResolvedValueOnce({ ok: false, code: "failed", error: "We couldn't save that. Check your connection and try again." });
    fireEvent.click(screen.getByRole("button", { name: "Move Film 5 to the top" }));
    expect(order()[0]).toBe("Film 5");
    expect(await screen.findByText(/We couldn't save that/)).toBeTruthy();
    await waitFor(() => expect(order()[0]).toBe("Film 1"));
  });

  it("drags a disc with the pointer and ignores a shaky click", async () => {
    show(many(3));
    const rows = [...list().querySelectorAll<HTMLElement>("[data-row]")];
    rows.forEach((row, i) => Object.defineProperties(row, { offsetTop: { value: i * 100, configurable: true }, offsetHeight: { value: 100, configurable: true } }));
    const grip = screen.getByRole("button", { name: /^Move Film 1, number/ });
    const pointer = (type: string, y: number) => new MouseEvent(type, { clientY: y, bubbles: true, button: 0 });
    const send = (target: EventTarget, type: string, y: number) => act(() => { target.dispatchEvent(Object.assign(pointer(type, y), { pointerId: 1, isPrimary: true })); });
    send(grip, "pointerdown", 150);
    send(window, "pointermove", 152);
    send(window, "pointerup", 152);
    expect(save).not.toHaveBeenCalled();
    send(grip, "pointerdown", 150);
    send(window, "pointermove", 270);
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    send(window, "pointerup", 270);
    await waitFor(() => expect(save).toHaveBeenCalledWith("move", "d1", 2));
    expect(order()).toEqual(["Film 2", "Film 3", "Film 1"]);
  });

  it("shows the placed order 1 beside order 2", () => {
    show(many(3), { next: { slot: 2, size: 6, fewest: 6 }, placed: [{ title: "Order 1", size: 6, discs: [], note: "Placed" }], status: { canOrder: true, notice: { tone: "info", title: "Waiting for order 2", text: "Your box ships when order 2 is in." } } });
    expect(within(list()).getAllByRole("heading").map((head) => head.textContent)).toEqual(["Order 2"]);
    expect(box().getByText("Placed")).toBeTruthy();
    expect(screen.getByText("Waiting for order 2")).toBeTruthy();
    expect(screen.getByText("Order 2: 3 of 6 discs")).toBeTruthy();
  });

  it("keeps the queue usable but offers no order while the member has to wait", () => {
    show(many(8), { status: { canOrder: false, notice: { tone: "info", title: "No plan yet", text: "Choose a plan to place an order.", action: { label: "See plans", href: "/subscribe" } } }, boxes: [{ number: 1042, label: "Return by January 22, 2027" }] });
    expect(screen.queryByRole("button", { name: /Place order/ })).toBeNull();
    expect(screen.getByRole("link", { name: "See plans" }).getAttribute("href")).toBe("/subscribe");
    expect(screen.getByRole("link", { name: /Box 1042/ }).textContent).toContain("Return by January 22, 2027");
    expect(order()).toHaveLength(8);
  });

  it("says what to do with an empty queue", () => {
    show([], { shelf: [disc(1)] });
    expect(screen.getByText("Your queue is empty")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse movies" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Film 1 to your queue" })).toBeTruthy();
  });
});
