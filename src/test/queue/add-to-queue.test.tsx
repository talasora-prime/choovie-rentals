import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AddToQueue } from "@/components/queue/AddToQueue";
import { QueueProvider } from "@/components/queue/QueueProvider";
import { ToastProvider } from "@/components/ui/Toast";
import type { DiscOption, TitleCard } from "@/lib/catalog/types";

const nav = vi.hoisted(() => ({ path: "/product-type/movies", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ push: nav.push }) }));

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };

const uhd: DiscOption = { discId: "uhd", format: "4K UHD", features: [], available: 0 };
const blu: DiscOption = { discId: "blu", format: "Blu-Ray", features: [], available: 2 };
const card = (discs: DiscOption[], more: Partial<TitleCard> = {}): TitleCard => ({
  id: "1", slug: "made", name: "Made", kind: "movie", year: 2001, rating: "R", runtimeMinutes: 94, posterKey: "made-00000000", posterColor: "#111111",
  comingSoon: false, releaseDate: null, discLabel: null, discs, synopsis: null, ...more,
});

let ids: string[] = [];
let signedIn = true;
const sent: { method: string; body: { discId: string; place?: number } }[] = [];

beforeEach(() => {
  ids = [];
  signedIn = true;
  sent.length = 0;
  nav.path = "/product-type/movies";
  nav.push.mockReset();
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET") return Response.json({ signedIn, ids });
    const body = JSON.parse(String(init!.body)) as { discId: string; place?: number };
    sent.push({ method, body });
    if (!signedIn) return Response.json({ error: "Log in to continue.", code: "signed_out" }, { status: 401 });
    if (method === "POST") ids = [...ids, body.discId];
    if (method === "DELETE") ids = ids.filter((id) => id !== body.discId);
    return Response.json({ ids, added: true });
  }));
});

const page = (title: TitleCard) => (
  <ToastProvider>
    <QueueProvider>
      <AddToQueue title={title} />
    </QueueProvider>
  </ToastProvider>
);
const ready = () => waitFor(() => expect(fetch).toHaveBeenCalled());

it("adds the best format on the shelf in one tap, and undoes it", async () => {
  render(page(card([uhd, blu])));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "Add Made to your queue" }));
  expect(await screen.findByText("Made on Blu-ray is in your queue")).toBeInTheDocument();
  expect(sent).toEqual([{ method: "POST", body: { discId: "blu" } }]);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(await screen.findByRole("button", { name: "Add Made to your queue" })).toBeInTheDocument();
  expect(ids).toEqual([]);
});

it("adds the format the list is filtered on, also when better formats are on the shelf", async () => {
  const dvd: DiscOption = { discId: "dvd", format: "DVD", features: [], available: 1 };
  window.history.replaceState(null, "", "/product-type/movies?format=dvd&genre=Family");
  try {
    render(page(card([{ ...uhd, available: 3 }, blu, dvd])));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add Made to your queue" }));
    expect(await screen.findByText("Made on DVD is in your queue")).toBeInTheDocument();
    expect(ids).toEqual(["dvd"]);
  } finally {
    window.history.replaceState(null, "", "/");
  }
});

it("lets the member change the format on the second tap", async () => {
  ids = ["blu"];
  render(page(card([uhd, blu])));
  fireEvent.click(await screen.findByRole("button", { name: /Made is in your queue/ }));
  expect(screen.getByText("All copies are out")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Choose 4K UHD" }));
  expect(await screen.findByText("Made is now in your queue on 4K UHD")).toBeInTheDocument();
  expect(sent.map((item) => [item.method, item.body.discId, item.body.place])).toEqual([["POST", "uhd", 0], ["DELETE", "blu", undefined]]);
  fireEvent.click(screen.getByRole("button", { name: /Made is in your queue/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remove from queue" }));
  await waitFor(() => expect(ids).toEqual([]));
});

it("sends a visitor to login and adds the disc afterwards", async () => {
  signedIn = false;
  const view = render(page(card([blu], { discLabel: "Season 1, disc 2" })));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "Add Made, Season 1, disc 2 to your queue" }));
  await waitFor(() => expect(nav.push).toHaveBeenCalledWith(expect.stringMatching(/^\/my-account\?next=/)));
  nav.path = "/my-account";
  view.rerender(page(card([blu])));
  await act(async () => {});
  expect(ids).toEqual([]);
  signedIn = true;
  nav.path = "/product-type/movies";
  view.rerender(page(card([blu])));
  expect(await screen.findByText("Made, Season 1, disc 2 is in your queue")).toBeInTheDocument();
  expect(ids).toEqual(["blu"]);
});

it("says so when it could not be saved, and shows nothing for a title without discs", async () => {
  const view = render(page(card([blu])));
  await ready();
  vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Add Made to your queue" }));
  expect(await screen.findByText(/We couldn't save that/)).toBeInTheDocument();
  view.rerender(page(card([])));
  expect(screen.queryByRole("button", { name: /queue/ })).not.toBeInTheDocument();
});
