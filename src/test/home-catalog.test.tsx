import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "../app/page";
import { CatalogError, findTitles } from "../lib/search";
import type { Title } from "../lib/catalog";

vi.mock("../lib/search", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/search")>(),
  findTitles: vi.fn(),
}));

const movie: Title = { slug: "live-catalog-movie", name: "Live Catalog Movie", kind: "movie", year: 2026, synopsis: "A catalog movie.", rating: "PG", runtime: "1h 30m", genres: ["Drama"], formats: ["DVD"], poster: ["#111", "#222"] };

beforeEach(() => {
  vi.mocked(findTitles).mockReset();
});

describe("homepage catalog recovery", () => {
  it.each(["unavailable", "not-ready", "incompatible"] as const)("keeps the homepage available when the catalog is %s", async (code) => {
    vi.mocked(findTitles).mockRejectedValue(new CatalogError(code, "Internal catalog diagnostic"));
    const { container } = render(await Home());
    expect(screen.getByRole("heading", { level: 1, name: /Rentals by Mail/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Frequently asked questions" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Subscribe$/i })).toHaveAttribute("href", "/subscribe");
    const featured = within(screen.getByRole("region", { name: "Featured new release movies" }));
    expect(featured.getByRole("alert")).toHaveTextContent("Featured movies are temporarily unavailable");
    expect(featured.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/");
    expect(featured.queryByText("No featured movies yet")).not.toBeInTheDocument();
    expect(screen.queryByText("Internal catalog diagnostic")).not.toBeInTheDocument();
    expect(container.querySelector("a[href^=\"/product/\"]")).toBeNull();
  });

  it("still renders returned movies and excludes coming-soon titles", async () => {
    vi.mocked(findTitles).mockResolvedValue({ items: [movie, { ...movie, slug: "upcoming", name: "Upcoming Movie", comingSoon: true }], total: 2 });
    render(await Home());
    expect(findTitles).toHaveBeenCalledWith("", undefined, 12, undefined, "movies");
    expect(screen.getAllByText(movie.name).length).toBeGreaterThan(0);
    expect(screen.queryByText("Upcoming Movie")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a genuinely empty catalog distinct from an outage", async () => {
    vi.mocked(findTitles).mockResolvedValue({ items: [], total: 0 });
    render(await Home());
    expect(screen.getByText("No featured movies yet")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse movies" })).toHaveAttribute("href", "/product-type/movies");
  });

  it("does not swallow an unrelated programming error", async () => {
    const failure = new Error("Unexpected rendering failure");
    vi.mocked(findTitles).mockRejectedValue(failure);
    await expect(Home()).rejects.toBe(failure);
  });
});
