// Decides if a TMDB entry is the title we asked for. A doubtful match is refused: a wrong poster is worse than a missing title.
import { plainName } from "../../src/lib/catalog/text";

export type Wish = {
  kind: "movie" | "show";
  name: string;
  /** Film: first release. Show: the year the show started. */
  year: number;
  /** Only when TMDB is known to count another release, such as The Evil Dead (1981, there 1983). Then this year must match exactly. */
  tmdbYear?: number;
  season?: number;
  /** Keeps an address that already exists. */
  slug?: string;
  seriesSlug?: string;
  /** Picks one of several films with the same name and year. Name and year are checked all the same. */
  tmdbId?: number;
  label?: string;
  comingSoon?: boolean;
  releaseDate?: string | null;
  discs?: number;
};

export type Candidate = { id: number; names: string[]; year: number | null };
export type Match = { id: number; note?: string } | { refused: string };

export function pickMatch(wish: Wish, candidates: Candidate[]): Match {
  const known = [...new Map(candidates.map((item) => [item.id, item])).values()];
  const pool = wish.tmdbId ? known.filter((item) => item.id === wish.tmdbId) : known;
  const wanted = plainName(wish.name);
  const named = pool.filter((item) => item.names.some((name) => plainName(name) === wanted));
  const seen = (items: Candidate[]) => items.slice(0, 4).map((item) => `${item.names[0]} (${item.year ?? "no year"}, id ${item.id})`).join("; ");
  if (named.length === 0) return { refused: pool.length ? `name differs, found ${seen(pool)}` : "not found" };

  // Festival and US release years are often one apart. An exact year always wins over a near one.
  const exact = named.filter((item) => item.year === (wish.tmdbYear ?? wish.year));
  const near = wish.tmdbYear ? [] : named.filter((item) => item.year !== null && Math.abs(item.year - wish.year) === 1);
  const best = exact.length ? exact : near;
  if (best.length === 0) return { refused: `year differs, found ${seen(named)}` };
  if (best.length > 1) return { refused: `more than one fits, set tmdbId: ${seen(best)}` };
  return exact.length ? { id: best[0]!.id } : { id: best[0]!.id, note: `TMDB says ${best[0]!.year}, list says ${wish.year}` };
}
