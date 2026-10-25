import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MovieBrowser } from "@/components/catalog/MovieBrowser";
import { refineMovies, type MovieQuery } from "@/components/catalog/browse";
import type { Title } from "@/lib/catalog";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={typeof href === "string" ? href : ""} {...rest}>
      {children}
    </a>
  ),
}));
const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));


vi.mock("@/components/TitleCard", () => ({
  TitleCard: ({ title }: { title: Title }) => <article>{title.name}</article>,
  Poster: ({ title }: { title: Title }) => <span>{title.name}</span>,
}));

function title(partial: Partial<Title> & Pick<Title, "slug" | "name">): Title {
  return {
    kind: "movie",
    year: 2000,
    synopsis: "",
    rating: "PG",
    runtime: "1h",
    genres: ["Drama"],
    formats: ["DVD"],
    poster: ["#111", "#222"],
    ...partial,
  };
}

const loaded = [
  title({ slug: "new-drama", name: "New Drama", year: 2024, genres: ["Drama"], rating: "PG-13", formats: ["Blu-Ray"] }),
  title({ slug: "old-action", name: "Old Action", year: 1980, genres: ["Action"], rating: "R", formats: ["DVD"] }),
  title({ slug: "mid-mystery", name: "Mid Mystery", year: 1999, genres: ["Mystery"], rating: "PG", formats: ["4K UHD"] }),
];

const base: MovieQuery = {
  s: "",
  format: "",
  genres: [],
  genreSearch: "",
  ratings: [],
  sounds: [],
  boutiques: [],
  from: "",
  to: "",
  orderby: "newest",
  page: 1,
  view: "grid",
};

describe("loaded movie refinements", () => {
  it("keeps every loaded title when only sort changes", () => {
    const newest = refineMovies(loaded, base).map((item) => item.slug);
    const oldest = refineMovies(loaded, { ...base, orderby: "release-year" }).map((item) => item.slug);
    expect(newest).toEqual(["new-drama", "mid-mystery", "old-action"]);
    expect(oldest).toEqual(["old-action", "mid-mystery", "new-drama"]);
    expect(newest).toHaveLength(loaded.length);
  });

  it("drops titles outside the selected genre, rating, and year bounds", () => {
    const refined = refineMovies(loaded, {
      ...base,
      genres: ["Drama", "Mystery"],
      ratings: ["PG"],
      from: "1990",
      to: "2000",
    });
    expect(refined.map((item) => item.slug)).toEqual(["mid-mystery"]);
  });

  it("ignores a partial year so a bad bound cannot hide titles", () => {
    expect(refineMovies(loaded, { ...base, from: "19", to: "202" })).toHaveLength(loaded.length);
  });

  it("shows the filtered page and numbered page links", () => {
    const many = Array.from({ length: 25 }, (_, index) =>
      title({ slug: `reel-${index + 1}`, name: `Reel ${String(index + 1).padStart(2, "0")}`, year: 2024, genres: ["Drama"], rating: "PG-13" }),
    );
    render(<MovieBrowser items={many} total={30} query={{ ...base, genres: ["Drama"], page: 2 }} />);
    expect(screen.getByText("Reel 25")).toBeInTheDocument();
    expect(screen.queryByText("Reel 01")).not.toBeInTheDocument();
    expect(screen.getByText(/1 of 25 matching movies/)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Movie pages" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2" })).toHaveAttribute("aria-current", "page");
  });

  it("restores page scroll and focus when the filter dialog closes", () => {
    const { rerender } = render(<MovieBrowser items={loaded} total={12} query={base} />);
    const filters = screen.getByRole("button", { name: "Filters" });
    fireEvent.click(filters);
    const dialog = screen.getByRole("dialog", { name: "Movie filters" });
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
    expect(dialog.querySelector('input[name="format"]')).toBeNull();

    const clear = dialog.querySelector("a");
    expect(clear).not.toBeNull();
    clear?.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Movie filters" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(filters).toHaveFocus();

    fireEvent.click(filters);
    expect(document.body.style.overflow).toBe("hidden");
    rerender(<MovieBrowser items={loaded} total={12} query={{ ...base, s: "drama" }} />);
    expect(screen.queryByRole("dialog", { name: "Movie filters" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("navigates an explicit sort choice without dropping the current query", () => {
    push.mockClear();
    render(
      <MovieBrowser
        items={loaded}
        total={3}
        query={{ ...base, s: "drama", format: "Blu-Ray", genres: ["Drama"], ratings: ["PG-13"], sounds: ["Dolby Atmos"], from: "1990", to: "2024", view: "list" }}
      />,
    );
    const selects = screen.getAllByRole("combobox", { name: "Sort" });
    expect(selects).toHaveLength(2);
    for (const select of selects) expect(select).toHaveValue("newest");
    fireEvent.change(selects[0], { target: { value: "name" } });
    expect(push).toHaveBeenCalledWith(
      "/product-type/movies?s=drama&format=Blu-Ray&genre=Drama&rating=PG-13&sound=Dolby+Atmos&from=1990&to=2024&orderby=name&view=list",
    );
  });
});
