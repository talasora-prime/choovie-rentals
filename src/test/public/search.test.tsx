import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push }) }));
import SearchOverlay from "@/components/search/SearchOverlay";
import { card } from "./card";

const onClose = vi.fn();
const answer = (items: unknown[], total = items.length) => new Response(JSON.stringify({ items, total }));
beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
const type = (text: string) => {
  const box = screen.getByRole("combobox");
  fireEvent.change(box, { target: { value: text } });
  return box;
};

it("finds while typing and opens the chosen title with the keyboard", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => answer([card({ slug: "alien", name: "Alien" }), card({ slug: "aliens", name: "Aliens" })], 12)));
  render(<SearchOverlay onClose={onClose} />);
  const box = type("alien");
  await screen.findByRole("option", { name: /Aliens/ });
  expect(fetch).toHaveBeenCalledWith("/api/search?s=alien", expect.anything());
  expect(screen.getByRole("status")).toHaveTextContent("12 results");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(box).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { selected: true }).id);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/product/aliens");
  expect(onClose).toHaveBeenCalled();
});

it("suggests a season as one, with its number of discs", async () => {
  const show = { kind: "show", name: "Fallout", year: 2025 } as const;
  vi.stubGlobal("fetch", vi.fn(async () => answer([{ ...card({ ...show, slug: "fallout-s2-d1", discLabel: "Season 2, disc 1" }), seasonDiscs: 3 }, { ...card({ ...show, slug: "one-d1", name: "Chernobyl", discLabel: "Season 1, disc 1" }), seasonDiscs: 1 }])));
  render(<SearchOverlay onClose={onClose} />);
  type("fall");
  expect(await screen.findByRole("option", { name: /Fallout/ })).toHaveTextContent(/^Fallout, Season 22025, Show, 3 discs/);
  expect(screen.getByRole("option", { name: /Chernobyl/ })).toHaveTextContent(/^Chernobyl, Season 1, disc 12025, Show/);
});

it("goes to all results with Enter, and from the last row", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => answer([card({})])));
  render(<SearchOverlay onClose={onClose} />);
  const box = type("a&b");
  await screen.findByRole("option", { name: /See all results/ });
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.keyDown(box, { key: "ArrowUp" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push.mock.calls).toEqual([["/search?s=a%26b"], ["/search?s=a%26b"]]);
});

it("says when nothing matches and when search does not answer", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(answer([])).mockResolvedValueOnce(new Response("", { status: 503 })));
  render(<SearchOverlay onClose={onClose} />);
  type("zzz");
  await screen.findByText(/No titles match “zzz”/);
  type("zzzz");
  await screen.findByText(/Search didn't answer/);
});

it("never shows an old answer after a newer question", async () => {
  const waiting: ((value: Response) => void)[] = [];
  vi.stubGlobal("fetch", vi.fn((_: string, { signal }: RequestInit) => new Promise((resolve, reject) => { waiting.push(resolve); signal!.addEventListener("abort", () => reject(new Error("aborted"))); })));
  render(<SearchOverlay onClose={onClose} />);
  type("old");
  await waitFor(() => expect(waiting).toHaveLength(1));
  type("new");
  await waitFor(() => expect(waiting).toHaveLength(2));
  waiting[1]!(answer([card({ name: "New film" })]));
  waiting[0]!(answer([card({ name: "Old film" })]));
  await screen.findByRole("option", { name: /New film/ });
  expect(screen.queryByText("Old film")).not.toBeInTheDocument();
});
