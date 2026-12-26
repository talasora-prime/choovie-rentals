import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AddToQueue } from "@/components/queue/AddToQueue";
import { AddSeason } from "@/components/queue/AddSeason";
import { likedFormat, likeFormat } from "@/components/queue/format-memory";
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
type Body = { discId: string; discIds?: string[]; place?: number; to?: string };
const sent: { method: string; body: Body }[] = [];

beforeEach(() => {
  ids = [];
  signedIn = true;
  sent.length = 0;
  nav.path = "/product-type/movies";
  nav.push.mockReset();
  sessionStorage.clear();
  localStorage.setItem("choovie-4k-told", "1");
  likeFormat(null);
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET") return Response.json({ signedIn, ids });
    const body = JSON.parse(String(init!.body)) as Body;
    sent.push({ method, body });
    if (!signedIn) return Response.json({ error: "Log in to continue.", code: "signed_out" }, { status: 401 });
    const named = body.discIds ?? [body.discId];
    const added = named.filter((id) => !ids.includes(id));
    if (method === "POST") ids = [...ids, ...added];
    if (method === "DELETE") ids = ids.filter((id) => !named.includes(id));
    if (method === "PATCH") ids = ids.map((id) => (id === body.discId ? body.to! : id));
    return Response.json({ ids, added: body.discIds ? added : true });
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
  expect(await screen.findByText(/^All copies are out/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Choose 4K UHD" }));
  expect(await screen.findByText(/^Made is now in your queue on 4K UHD/)).toBeInTheDocument();
  expect(sent).toEqual([{ method: "PATCH", body: { discId: "blu", to: "uhd" } }]);
  fireEvent.click(screen.getByRole("button", { name: /Made is in your queue/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove from queue" }));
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
  expect(await screen.findByText("Made, Season 1, disc 2 on Blu-ray is in your queue")).toBeInTheDocument();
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

const inStock = { ...uhd, available: 1 };
const dvd: DiscOption = { discId: "dvd", format: "DVD", features: [], available: 1 };
const addMade = () => fireEvent.click(screen.getByRole("button", { name: "Add Made to your queue" }));

it("names the format, offers the others in one tap and uses that one from then on", async () => {
  const view = render(page(card([inStock, blu, dvd])));
  await ready();
  addMade();
  expect(await screen.findByText("Made on 4K UHD is in your queue")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Change to DVD" }));
  expect(await screen.findByText("Made is now in your queue on DVD")).toBeInTheDocument();
  expect(ids).toEqual(["dvd"]);
  expect([likedFormat(), document.cookie]).toEqual(["DVD", expect.stringContaining("choovie-format=dvd")]);

  ids = [];
  view.unmount();
  render(page(card([inStock, blu, { ...dvd, available: 0 }])));
  addMade();
  expect(await screen.findByText("Made on DVD is in your queue. All copies are out right now")).toBeInTheDocument();
});

it("undo after a change brings back the disc and the format that was liked before", async () => {
  likeFormat("Blu-Ray");
  render(page(card([inStock, blu])));
  await ready();
  addMade();
  fireEvent.click(await screen.findByRole("button", { name: "Change to 4K UHD" }));
  await screen.findByText(/now in your queue on 4K UHD/);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(ids).toEqual(["blu"]));
  await waitFor(() => expect(likedFormat()).toBe("Blu-Ray"));
});

it("falls back when the title doesn't come in the liked format, and offers nothing for a single format", async () => {
  likeFormat("DVD");
  render(page(card([blu])));
  await ready();
  addMade();
  expect(await screen.findByText("Made on Blu-ray is in your queue")).toBeInTheDocument();
  expect(screen.queryByText("Change to")).toBeNull();
});

it("a list filtered on a format wins over the liked one", async () => {
  likeFormat("DVD");
  window.history.replaceState(null, "", "/product-type/movies?format=blu-ray");
  try {
    render(page(card([inStock, blu, dvd])));
    await ready();
    addMade();
    await waitFor(() => expect(ids).toEqual(["blu"]));
    expect(likedFormat()).toBe("DVD");
  } finally {
    window.history.replaceState(null, "", "/");
  }
});

it("says once that 4K UHD needs a 4K player", async () => {
  localStorage.removeItem("choovie-4k-told");
  render(page(card([inStock, blu])));
  await ready();
  addMade();
  expect(await screen.findByText("Made on 4K UHD is in your queue. 4K UHD needs a 4K player")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Add Made to your queue" });
  addMade();
  expect(await screen.findByText("Made on 4K UHD is in your queue")).toBeInTheDocument();
});

const season = (formats: DiscOption["format"][][]) => formats.map((list, i) => card(list.map((format) => ({ discId: `${i + 1}-${format}`, format, features: [], available: 1 })), { id: String(i), slug: `fallout-${i + 1}`, name: "Fallout", kind: "show" }));
const seasonPage = (discs: TitleCard[], format?: DiscOption["format"]) => <ToastProvider><QueueProvider><AddSeason name="Fallout, Season 2" discs={discs} format={format} /></QueueProvider></ToastProvider>;

it("adds a season in one format, leaves queued discs alone, says what is missing, and undoes only its own", async () => {
  ids = ["1-DVD"];
  render(seasonPage(season([["4K UHD", "DVD"], ["4K UHD", "Blu-Ray"], ["Blu-Ray", "DVD"], ["DVD"]]), "Blu-Ray"));
  fireEvent.click(await screen.findByRole("button", { name: "Add the other 3 discs: Fallout, Season 2" }));
  expect(await screen.findByText("Fallout, Season 2: 2 discs on Blu-ray are in your queue. 1 was there already. 1 disc doesn't come on Blu-ray")).toBeInTheDocument();
  expect(ids).toEqual(["1-DVD", "2-Blu-Ray", "3-Blu-Ray"]);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(ids).toEqual(["1-DVD"]));
});

it("a season takes the liked format, else the one most discs have, and says when all are queued", async () => {
  const view = render(seasonPage(season([["4K UHD", "DVD"], ["DVD"], ["DVD"]])));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: /^Add all 3 discs/ }));
  await waitFor(() => expect(ids).toEqual(["1-DVD", "2-DVD", "3-DVD"]));
  expect(await screen.findByText("All 3 discs are in your queue")).toBeInTheDocument();
  view.unmount();
  ids = [];
  likeFormat("Blu-Ray");
  render(seasonPage(season([["4K UHD", "Blu-Ray"], ["4K UHD", "Blu-Ray"]])));
  fireEvent.click(await screen.findByRole("button", { name: /^Add both discs/ }));
  await waitFor(() => expect(ids).toEqual(["1-Blu-Ray", "2-Blu-Ray"]));
});

it("remembers a whole season over the login", async () => {
  signedIn = false;
  const discs = season([["DVD"], ["DVD"]]);
  const view = render(seasonPage(discs));
  await ready();
  fireEvent.click(screen.getByRole("button", { name: /^Add both discs/ }));
  await waitFor(() => expect(nav.push).toHaveBeenCalled());
  signedIn = true;
  nav.path = "/my-account";
  view.rerender(seasonPage(discs));
  expect(await screen.findByText("Fallout, Season 2: 2 discs on DVD are in your queue")).toBeInTheDocument();
  expect(ids).toEqual(["1-DVD", "2-DVD"]);
});
