import type { ReactNode } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Title } from "@/lib/catalog";
import { findTitle } from "@/lib/catalog";
import {
  comingSoonPath,
  formatReleaseDate,
  parseComingSoonQuery,
  requestedComingSoonPath,
  selectTitles,
} from "@/lib/coming-soon";
import { findTitles } from "@/lib/search";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), redirect: (url: string) => { throw new Error(`NEXT_REDIRECT:${url}`); } }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/form", () => ({
  default: ({ action, children, ...rest }: { action: string; children?: ReactNode }) => (
    <form action={action} {...rest}>
      {children}
    </form>
  ),
}));

import ComingSoonPage from "../app/product-type/coming-soon/page";
import ComingSoonLoading from "../app/product-type/coming-soon/loading";
import ComingSoonError from "../app/product-type/coming-soon/error";
import { ComingSoonFailure } from "../components/coming-soon/ComingSoonCatalog";
import MoviesPage from "../app/product-type/movies/page";
import Home from "../app/page";

function fixture(patch: Partial<Title> & Pick<Title, "slug" | "name">): Title {
  return {
    kind: "movie",
    year: 2026,
    synopsis: "",
    rating: "PG",
    runtime: "1h 00m",
    genres: ["Drama"],
    formats: ["Blu-Ray"],
    poster: ["#111111", "#000000"],
    comingSoon: true,
    releaseDate: null,
    ...patch,
  };
}

const dated = [
  fixture({ slug: "b", name: "B", releaseDate: null }),
  fixture({ slug: "a", name: "A", releaseDate: null }),
  fixture({ slug: "d", name: "D", releaseDate: "2010-07-06" }),
  fixture({ slug: "c", name: "C", releaseDate: "2010-07-06" }),
  fixture({ slug: "e", name: "E", releaseDate: "2000-11-10" }),
];

describe("coming soon ordering", () => {
  it("formats a calendar date without shifting the day", () => {
    expect(formatReleaseDate("2010-07-06")).toBe("07/06/2010");
    expect(formatReleaseDate("2000-11-10")).toBe("11/10/2000");
    expect(formatReleaseDate("2024-02-29")).toBe("02/29/2024");
    expect(formatReleaseDate("2023-02-29")).toBeNull();
    expect(formatReleaseDate("2026-02-31")).toBeNull();
    expect(formatReleaseDate(null)).toBeNull();
  });

  it("puts tied dates in slug order and undated titles last in both directions", () => {
    const rows = [...dated, fixture({ slug: "bad", name: "Bad", releaseDate: "2026-02-31" })];
    expect(selectTitles(rows, { orderby: "release-date-asc", pageSize: 8 }).items.map((item) => item.slug)).toEqual(["e", "c", "d", "a", "b", "bad"]);
    expect(selectTitles(rows, { orderby: "release-date-desc", pageSize: 8 }).items.map((item) => item.slug)).toEqual(["c", "d", "e", "a", "b", "bad"]);
  });

  it("sorts the catalog before taking the page", async () => {
    const ascending = await findTitles("", undefined, 48, undefined, "coming-soon", { orderby: "release-date-asc", pageSize: 8 });
    expect(ascending.items.map((item) => item.slug)).toEqual([
      "little-nicky",
      "funny-farm-spies-like-us",
      "last-man-standing-the-last-boyscout",
      "coyote-vs-acme",
      "ice-cream-man",
      "mutiny",
      "practical-magic-2",
      "the-uprising",
    ]);
    const descending = await findTitles("", undefined, 48, undefined, "coming-soon", { orderby: "release-date-desc", page: 1, pageSize: 8 });
    expect(descending.items.map((item) => item.slug).slice(0, 3)).toEqual([
      "funny-farm-spies-like-us",
      "last-man-standing-the-last-boyscout",
      "little-nicky",
    ]);
    expect(descending.items.at(-1)?.releaseDate ?? null).toBeNull();
    const pageTwo = selectTitles(
      Array.from({ length: 10 }, (_, index) => fixture({ slug: `t-${index}`, name: `Title ${index}` })),
      { orderby: "name", page: 2, pageSize: 8 },
    );
    expect(pageTwo.total).toBe(10);
    expect(pageTwo.items).toHaveLength(2);
  });

  it("recovers an invalid sort to newest and keeps coming soon out of movies", async () => {
    const newest = await findTitles("", undefined, 48, undefined, "coming-soon", { orderby: "newest", pageSize: 8 });
    const invalid = await findTitles("", undefined, 48, undefined, "coming-soon", { orderby: "nope", pageSize: 8 });
    expect(invalid.items.map((item) => item.slug)).toEqual(newest.items.map((item) => item.slug));
    const movies = await findTitles("", undefined, 48, undefined, "movies");
    expect(movies.items.some((item) => item.comingSoon === true)).toBe(false);
    expect(movies.items.map((item) => item.slug)).toContain("made");
    expect(movies.items.map((item) => item.slug)).not.toContain("mutiny");
    expect((await findTitles("mutiny")).items[0]?.slug).toBe("mutiny");
    expect(findTitle("funny-farm-spies-like-us")).toMatchObject({ year: 1988, releaseDate: "2010-07-06", comingSoon: true });
    expect(findTitle("mutiny")?.releaseDate ?? null).toBeNull();
  });
});

describe("featured row", () => {
  it("keeps movies that are not coming soon, including the title-page samples", async () => {
    render(await Home());
    const root = document.getElementById("featured");
    expect(root).not.toBeNull();
    const featured = within(root!);
    for (const name of [
      "Made (2001)",
      "Night Harbor (2025)",
      "Paper Moons (2024)",
      "The Long Field (2023)",
      "Signal (2026)",
      "Glasshouse (2022)",
      "Johnny Handsome (1989)",
      "Undisputed (2002)",
      "Eddington (2025)",
      "A Bridge Too Far (1977)",
      "Night of the Juggler (1980)",
      "Toy Story 5 (2026)",
    ]) {
      expect(featured.getByRole("heading", { name })).toBeInTheDocument();
    }
    expect(featured.getAllByRole("heading", { level: 3 })).toHaveLength(12);
    expect(screen.queryByRole("heading", { name: /Mutiny/ })).toBeNull();
    expect(screen.queryByAltText("Mutiny")).toBeNull();
    expect(screen.queryByAltText("Ice Cream Man")).toBeNull();
  });

  describe("coming soon page", () => {
  it("shows list dates, prices, and product links", async () => {
    render(await ComingSoonPage({ searchParams: Promise.resolve({ view: "list", orderby: "release-date-asc" }) }));
    expect(screen.getByRole("heading", { name: "Little Nicky (2000)" })).toBeInTheDocument();
    expect(screen.getByText("Release date: 11/10/2000")).toBeInTheDocument();
    expect(screen.getAllByText("Release date: 07/06/2010")).toHaveLength(2);
    expect(screen.getAllByText("Release date not listed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Mutiny" })[0]).toHaveAttribute("href", "/product/mutiny");
    expect(screen.getAllByRole("link", { name: /More Info/ })[0]).toHaveAttribute("href", "/product/little-nicky");
    expect(screen.queryByText(/Sound Technology/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Boutique Label/)).not.toBeInTheDocument();
  });

  it("keeps search, filters, sort, view, and page in the links", async () => {
    const raw = { s: "farm", genre: "Comedy", format: "Blu-Ray", rating: "PG", year: "1988-2010", view: "list", page: "2", orderby: "release-date-asc" };
    const query = parseComingSoonQuery(raw);
    render(await ComingSoonPage({ searchParams: Promise.resolve(raw) }));
    expect(screen.getByRole("link", { name: "Grid view" })).toHaveAttribute("href", comingSoonPath(query, { view: "grid" }));
    expect(screen.getByRole("checkbox", { name: "Comedy" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Blu-Ray" })).toBeChecked();
    expect(screen.getByLabelText("Release year range")).toHaveValue("1988-2010");
    fireEvent.click(screen.getByRole("button", { name: "Release Date ASC" }));
    expect(screen.getByRole("menuitemradio", { name: /Name A-Z/ })).toHaveAttribute("href", comingSoonPath(query, { orderby: "name", page: 1 }));
    expect(screen.getByRole("menu", { name: "Sort movies" }).className).toContain("motion-reduce:transition-none");
    const sortButton = screen.getByRole("button", { name: "Release Date ASC" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Sort movies" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(sortButton);
    expect(document.querySelector('form')?.querySelector('input[name="page"]')).toBeNull();
    expect(screen.getByRole("searchbox", { name: "Search titles" })).toHaveClass("min-w-0", "w-full");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search genres" }), { target: { value: "zzz" } });
    expect(screen.getByRole("checkbox", { name: "Comedy" })).toBeChecked();
  });

  it("drops a default year and an empty search from the address", () => {
    const raw = { s: "", year: "1908-2026", orderby: "newest", page: "1", view: "grid" };
    expect(requestedComingSoonPath(raw)).toBe("/product-type/coming-soon?s=&year=1908-2026&view=grid&orderby=newest&page=1".replace("s=&", ""));
    expect(comingSoonPath(parseComingSoonQuery(raw))).toBe("/product-type/coming-soon");
    expect(requestedComingSoonPath(raw)).not.toBe(comingSoonPath(parseComingSoonQuery(raw)));
  });

  it("keeps an invalid year and a page past the end distinct from a real empty catalog", async () => {
    render(await ComingSoonPage({ searchParams: Promise.resolve({ year: "nope" }) }));
    expect(screen.getByRole("heading", { name: "No coming soon movies found" })).toBeInTheDocument();
    render(await ComingSoonPage({ searchParams: Promise.resolve({ year: "2010-1988" }) }));
    expect(screen.getAllByRole("heading", { name: "No coming soon movies found" })).toHaveLength(2);
    render(await ComingSoonPage({ searchParams: Promise.resolve({ page: "40" }) }));
    expect(screen.getByRole("heading", { name: "No titles on this page" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "First page" })).toHaveAttribute("href", "/product-type/coming-soon");
  });

  it("keeps a selected genre visible while the genre search hides the others", async () => {
    render(await ComingSoonPage({ searchParams: Promise.resolve({ genre: "Western" }) }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search genres" }), { target: { value: "zzz" } });
    expect(screen.getByRole("checkbox", { name: "Western" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Western" }).closest("span")).not.toHaveClass("hidden");
    expect(screen.getByRole("checkbox", { name: "Action" }).closest("span")).toHaveClass("hidden");
  });

  it("names a configured failure and does not fill it with sample titles", () => {
    const query = parseComingSoonQuery({ s: "farm", orderby: "release-date-asc" });
    render(
      <ComingSoonFailure
        query={query}
        failure={{
          code: "incompatible",
          message: "The titles collection has no comingSoon field. The existing collection was left unchanged.",
        }}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("no comingSoon field");
    expect(screen.getByRole("link", { name: "Check again" })).toHaveAttribute("href", "/product-type/coming-soon?s=farm&orderby=release-date-asc");
    expect(screen.getByText(/does not repair/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Coyote/ })).not.toBeInTheDocument();
    render(
      <ComingSoonFailure
        query={parseComingSoonQuery({})}
        failure={{ code: "unavailable", message: "The catalog did not respond. Sample titles were not substituted." }}
      />,
    );
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/product-type/coming-soon");
  });

  it("shows the empty recovery and the loading and retry states", async () => {
    render(await ComingSoonPage({ searchParams: Promise.resolve({ s: "not-a-real-title" }) }));
    expect(screen.getByRole("heading", { name: "No coming soon movies found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/product-type/coming-soon");
    expect(screen.getByRole("link", { name: "Browse Coming Soon" })).toHaveAttribute("href", "/product-type/coming-soon");
    render(<ComingSoonLoading />);
    const loading = screen.getByRole("heading", { name: "Updating coming soon movies..." }).closest("section");
    expect(loading).not.toBeNull();
    expect(within(loading as HTMLElement).getByText("Format, genre, rating, and release year stay available when results return.")).toBeInTheDocument();
    expect(within(loading as HTMLElement).getByRole("status")).toHaveTextContent("Applying your selected filters and sorting.");
    const reset = vi.fn();
    render(<ComingSoonError error={new Error("down")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("leaves coming soon titles out of the movies page", async () => {
    render(await MoviesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { name: /Made/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Mutiny/ })).not.toBeInTheDocument();
  });
});
});
