import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TitleDetail from "@/app/product/[slug]/page";
import MoviesPage from "@/app/product-type/movies/page";
import ShowsPage from "@/app/product-type/tv-shows/page";
import ShowsLoading from "@/app/product-type/tv-shows/loading";
import { queueableSampleFormat } from "@/lib/queue/queue";
import { findTitles } from "@/lib/search";
import { expandShowGenres, parseShowsQuery } from "@/lib/shows";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

beforeEach(() => {
  delete process.env.TYPESENSE_API_KEY;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ lines: [], count: 0 }) })),
  );
});

describe("shows grid", () => {
  it("lists each disc, keeps a blank runtime clean, and links to the disc page", async () => {
    render(await ShowsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: "Shows" })).toBeInTheDocument();
    const bonus = screen.getByRole("heading", { name: /Northline - Season 2 - Disc 4 \(Bonus Features\) \(2025\)/ });
    const card = bonus.closest("article");
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("Runtime not listed");
    expect(card?.textContent).toContain("TV-14");
    expect(card?.textContent).toContain("4k UHD");
    expect(card?.textContent).toContain("Bonus disc");
    expect(card?.textContent).not.toMatch(/·\s*·/);
    expect(within(card as HTMLElement).getByRole("link", { name: "More Info" })).toHaveAttribute("href", "/product/northline-s2-d4-bonus");
    expect(screen.getByRole("checkbox", { name: "TV-MA" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "4K Ultra HD" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^Blu-ray$/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Blu-ray + Digital" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "SD on Blu-Ray" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show genres" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("heading", { name: /Made/ })).not.toBeInTheDocument();
  });

  it("filters TV-MA and pages the remaining discs", async () => {
    const { unmount } = render(await ShowsPage({ searchParams: Promise.resolve({ rating: "TV-MA" }) }));
    expect(screen.getByRole("checkbox", { name: "TV-MA" })).toBeChecked();
    expect(screen.getByRole("heading", { name: /After Hours Unit - Season 4 - Disc 1/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Northline - Season 2 - Disc 1/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/product-type/tv-shows?rating=TV-MA&page=2");
    unmount();

    render(await ShowsPage({ searchParams: Promise.resolve({ rating: "TV-MA", page: "2" }) }));
    expect(screen.getByRole("heading", { name: /Paper Static - Season 1 - Disc 1/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Harbor Desk - Season 1 - Disc 1/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /After Hours Unit/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1" })).toHaveAttribute("href", "/product-type/tv-shows?rating=TV-MA");
  });

  it("opens a bonus disc on its own detail page", async () => {
    render(await TitleDetail({ params: Promise.resolve({ slug: "glass-orchard-s1-d2-bonus" }) }));
    expect(screen.getAllByRole("heading", { name: /Glass Orchard - Season 1 - Disc 2 \(Bonus Features\)/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "← Back to Shows" })).toHaveAttribute("href", "/product-type/tv-shows");
    expect(screen.getAllByText("SD on Blu-Ray").length).toBeGreaterThan(0);
    expect(screen.getAllByText("TV-MA").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Season 1 · Disc 2 · Bonus Features").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Related TV shows" })).toBeInTheDocument();
    expect(screen.getByText("Show format")).toBeInTheDocument();
    expect(screen.queryByText(/·\s*·/)).not.toBeInTheDocument();
  });

  it("shows the prototype loading and empty states", () => {
    const { unmount } = render(<ShowsLoading />);
    expect(screen.getByRole("heading", { name: "Updating shows…" })).toBeInTheDocument();
    expect(screen.getAllByText("Loading disc…").length).toBeGreaterThan(0);
    unmount();
  });

  it("uses the prototype format and genre labels when filtering", async () => {
    expect(parseShowsQuery({ format: "Blu-ray + Digital" }).formats).toEqual(["Blu-Ray + Blu-Ray 3D"]);
    expect(expandShowGenres(["Action & Adventure", "Drama"])).toEqual(["Action", "Adventure", "Drama"]);

    const { unmount } = render(await ShowsPage({ searchParams: Promise.resolve({ format: "SD on Blu-Ray" }) }));
    expect(screen.getByRole("checkbox", { name: "SD on Blu-Ray" })).toBeChecked();
    expect(screen.getByRole("heading", { name: /Glass Orchard - Season 1 - Disc 2/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Northline/ })).not.toBeInTheDocument();
    unmount();

    render(await ShowsPage({ searchParams: Promise.resolve({ year: "nope" }) }));
    expect(screen.getByRole("heading", { name: "No shows found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/product-type/tv-shows");
    expect(screen.getByRole("link", { name: "Browse all shows" })).toHaveAttribute("href", "/product-type/tv-shows");
  });
});

describe("kind=show search", () => {
  it("returns only shows, filters TV-MA, and pages", async () => {
    const all = await findTitles("", undefined, 48, undefined, "shows", { orderby: "newest", page: 1, pageSize: 8 });
    expect(all.total).toBe(18);
    expect(all.items).toHaveLength(8);
    expect(all.items.every((item) => item.kind === "show")).toBe(true);

    const rated = await findTitles("", undefined, 8, undefined, "shows", {
      ratings: ["TV-MA"],
      orderby: "newest",
      page: 1,
      pageSize: 8,
    });
    expect(rated.total).toBe(10);
    expect(rated.items.every((item) => item.rating === "TV-MA")).toBe(true);
    const pageTwo = await findTitles("", undefined, 8, undefined, "shows", {
      ratings: ["TV-MA"],
      orderby: "newest",
      page: 2,
      pageSize: 8,
    });
    expect(pageTwo.items.map((item) => item.slug)).toEqual(["paper-static-s1-d1", "harbor-desk-s1-d1"]);

    const sd = await findTitles("", "SD on Blu-Ray", 8, undefined, "shows");
    expect(sd.items.map((item) => item.slug)).toEqual(["glass-orchard-s1-d2-bonus"]);
    expect(sd.items[0]?.runtime).toBe("");

    const movies = await findTitles("", undefined, 48, undefined, "movies");
    expect(movies.items.some((item) => item.kind === "show")).toBe(false);
    expect(movies.items.map((item) => item.slug)).toContain("made");

    const early = await findTitles("", undefined, 8, undefined, "shows", { year: "1930-1939", pageSize: 8 });
    expect(early.items.map((item) => item.slug)).toEqual(["harbor-desk-s1-d1"]);
    expect(await findTitles("", undefined, 8, undefined, "shows", { year: "nope", pageSize: 8 })).toEqual({ items: [], total: 0 });
  });

  it("includes shows in a catalog search and keeps them off the movies grid", async () => {
    const searched = await findTitles("northline", undefined, 8, undefined, "catalog");
    expect(searched.total).toBeGreaterThan(0);
    expect(searched.items.every((item) => item.kind === "show")).toBe(true);
    expect((await findTitles("northline", undefined, 8, undefined, "movies")).items).toEqual([]);
    expect((await findTitles("mutiny", undefined, 8, undefined, "catalog")).items).toEqual([]);

    render(await MoviesPage({ searchParams: Promise.resolve({ s: "northline" }) }));
    expect(screen.getByRole("heading", { name: /Northline - Season 2 - Disc 1/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Mutiny/ })).not.toBeInTheDocument();
  });

  it("lets a show disc join the queue and refuses a catalog-only format", () => {
    expect(queueableSampleFormat("northline-s2-d1", "Blu-Ray")).toBe(true);
    expect(queueableSampleFormat("northline-s2-d1", "4K UHD")).toBe(true);
    expect(queueableSampleFormat("glass-orchard-s1-d2-bonus", "SD on Blu-Ray")).toBe(false);
    expect(queueableSampleFormat("glass-orchard-s1-d2-bonus", "Blu-Ray")).toBe(false);
    expect(queueableSampleFormat("not-a-title", "DVD")).toBe(false);
  });
});
