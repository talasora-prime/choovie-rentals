import type { TitleCard } from "@/lib/catalog/types";

/** A film with one copy in stock. */
export const card = (part: Partial<TitleCard>): TitleCard => ({
  id: part.slug ?? "film", slug: "film", name: "Film", kind: "movie", year: 1999, rating: "R", runtimeMinutes: 100, posterKey: "film-00000000", posterColor: "#223344",
  comingSoon: false, releaseDate: null, discLabel: null, discs: [{ discId: "1", format: "4K UHD", features: [], available: 1 }], synopsis: null, ...part,
});
