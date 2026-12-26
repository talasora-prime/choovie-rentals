import { describe, expect, it, vi } from "vitest";
import { pageNumbers } from "@/components/catalog/Pages";
import { groupSeasons } from "@/components/catalog/group-seasons";
import { chipsOf, clearAll, hrefOf, sortsFor, toggle, valuesOf } from "@/components/catalog/state";
import { discDate, runtimeText, stockNote } from "@/components/site/format";
import { reviewsLink, youtubeId } from "@/components/title/trailer";
import { parseCatalogQuery } from "@/lib/catalog/url";
import { remember } from "@/lib/catalog/cache";
import { card } from "./card";

vi.mock("@/lib/catalog/queries", () => ({ listTitles: vi.fn(), shelf: vi.fn() }));

const PATH = "/product-type/movies";
const read = (href: string) => parseCatalogQuery("movies", Object.fromEntries(new URL(href, "http://x").searchParams));

describe("filters in the address", () => {
  it("survive a round trip", () => {
    const query = read(`${PATH}?format=4k,3d&sound=Dolby Atmos&genre=Horror,Drama&rating=PG-13&label=Criterion&decade=1980&stock=1&orderby=name&page=3`);
    expect(read(hrefOf(PATH, query, "grid"))).toEqual(query);
    expect(hrefOf(PATH, query, "list")).toContain("view=list");
  });

  it("go on and off again, back on the first page", () => {
    const start = read(`${PATH}?page=4`);
    const on = toggle(start, "decades", "1980");
    expect(hrefOf(PATH, on, "grid")).toBe(`${PATH}?decade=1980`);
    expect(hrefOf(PATH, toggle(on, "decades", "1980"), "grid")).toBe(PATH);
  });

  it("leave the address clean after clear all, and best match goes with the words", () => {
    const query = read(`${PATH}?s=alien&format=4k&stock=1`);
    expect(sortsFor(query)).toContain("match");
    expect(hrefOf(PATH, clearAll(query), "grid")).toBe(PATH);
    expect(sortsFor(clearAll(query))).not.toContain("match");
  });

  it("each have a chip that takes only that one away", () => {
    const chips = chipsOf(read(`${PATH}?s=alien&format=blu-ray&decade=1980&stock=1`));
    expect(chips.map((chip) => chip.label)).toEqual(["“alien”", "Blu-ray", "1980s", "In stock"]);
    expect(hrefOf(PATH, chips[1]!.without, "grid")).toBe(`${PATH}?s=alien&decade=1980&stock=1`);
  });

  it("on the search page the words stand in the field: no chip, and clear all keeps them", () => {
    const query = parseCatalogQuery("all", { s: "alien", format: "4k" });
    expect(chipsOf(query).map((chip) => chip.label)).toEqual(["4K UHD"]);
    expect(hrefOf("/search", clearAll(query), "grid")).toBe("/search?s=alien");
  });

  it("stay in the list when they match nothing", () => {
    const none = { formats: [], features: [], genres: [], ratings: [], labels: [], decades: [] };
    expect(valuesOf(none, read(`${PATH}?genre=Western`), "genres")).toEqual([{ value: "Western", label: "Western", count: 0 }]);
  });
});

it.each([
  [1, 1, [1]], [1, 3, [1, 2, 3]], [5, 12, [1, null, 4, 5, 6, null, 12]], [3, 12, [1, 2, 3, 4, null, 12]], [12, 12, [1, null, 11, 12]],
])("page %i of %i", (page, last, expected) => expect(pageNumbers(page, last)).toEqual(expected));

it("groups the discs of a season in watching order", () => {
  const discs = [["b", "Season 1, disc 10"], ["a", "Season 1, disc 2"], ["c", "Season 2, disc 1"]].map(([slug, discLabel]) => card({ slug, discLabel, name: "Show", kind: "show" }));
  expect(groupSeasons(discs).map((group) => [group.season, group.discs.map((disc) => disc.slug)])).toEqual([["Season 1", ["a", "b"]], ["Season 2", ["c"]]]);
});

it("says what a visitor must know about stock", () => {
  expect(stockNote(card({}))).toBeUndefined();
  expect(stockNote(card({ discs: [{ discId: "1", format: "DVD", features: [], available: 0 }] }))).toBe("Out of stock");
  expect(stockNote(card({ comingSoon: true, releaseDate: "2027-03-03" }))).toBe("Coming March 3, 2027");
  expect(stockNote(card({ comingSoon: true }))).toBe("Release date to follow");
  expect([runtimeText(162), runtimeText(60), runtimeText(45), runtimeText(null)]).toEqual(["2h 42m", "1h", "45m", null]);
});

it("plays only YouTube addresses and links only https reviews", () => {
  for (const good of ["https://www.youtube.com/watch?v=abcdefghijk", "https://youtu.be/abcdefghijk?t=3", "https://www.youtube-nocookie.com/embed/abcdefghijk"]) expect(youtubeId(good)).toBe("abcdefghijk");
  for (const bad of [null, "", "abcdefghijk", "https://evil.example/watch?v=abcdefghijk", "https://youtube.com.evil.example/watch?v=abcdefghijk", "https://youtu.be/\"onload=x"]) expect(youtubeId(bad)).toBeNull();
  expect(reviewsLink("https://www.imdb.com/title/tt1/reviews")).toMatchObject({ site: "IMDb" });
  expect(reviewsLink("javascript:alert(1)")).toBeNull();
  expect(reviewsLink("http://www.imdb.com/")).toBeNull();
});

it("remembers an answer for its time, but never a failure", async () => {
  vi.useFakeTimers();
  const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue("fine");
  await expect(remember("test", 60, load)).rejects.toThrow("down");
  expect([await remember("test", 60, load), await remember("test", 60, load)]).toEqual(["fine", "fine"]);
  expect(load).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(61_000);
  await remember("test", 60, load);
  expect(load).toHaveBeenCalledTimes(3);
  vi.useRealTimers();
});

it("the date of a disc says that it is the disc's, and is left out when unknown", () => {
  expect(discDate("2026-10-20", "2026-12-26")).toBe("Disc released Oct 20, 2026");
  expect(discDate("2027-01-05", "2026-12-26")).toBe("Disc comes out Jan 5, 2027");
  expect(discDate(null, "2026-12-26")).toBe("");
});
