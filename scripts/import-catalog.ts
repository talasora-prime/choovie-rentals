// Loads plans, the 20OFF code and data/catalog into Postgres: npm run db:seed
// Safe to repeat: it updates titles by slug, adds missing discs and copies, and never touches copies that are out.
import { readFile } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../src/db";
import { discCopies, discountCodes, discs, plans as planTable, titles } from "../src/db/schema";
import { isDiscFormat } from "../src/lib/catalog/types";
import { plans } from "../src/lib/plans";
import { newDiscCode } from "../src/lib/rentals/codes";

type SourceDisc = { format: string; features?: string[]; copies?: number; replacementCents?: number; previewData?: boolean };
export type SourceTitle = {
  slug: string; name: string; kind: "movie" | "show"; year: number | null; rating: string | null; runtimeMinutes: number | null;
  genres: string[]; director: string | null; cast: string[]; synopsis: string | null; formats: SourceDisc[];
  tagline?: string; label?: string; trailerUrl?: string; reviewsUrl?: string; comingSoon?: boolean; releaseDate?: string | null; addedAt?: string;
  seriesSlug?: string; seriesName?: string; seasonNumber?: number; discNumber?: number; episodes?: string;
  tmdbId?: number; imdbId?: string; tvdbId?: number; popularity?: number; source?: string;
};

const REPLACEMENT: Record<string, number> = { "4K UHD": 2999, "Blu-Ray": 1999, "Blu-Ray + Blu-Ray 3D": 2999, DVD: 1499 };
const sortName = (name: string) => name.toLowerCase().replace(/^(the|a|an) /, "");

async function main() {
  const source = JSON.parse(await readFile("data/catalog/titles.json", "utf8")) as SourceTitle[];
  const posters = JSON.parse(await readFile("data/catalog/posters.json", "utf8")) as Record<string, { key: string; color: string }>;
  const database = db();
  await database.transaction(async (tx) => {
    for (const { slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular = false } of plans) {
      const values = { name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular };
      await tx.insert(planTable).values({ slug, ...values }).onConflictDoUpdate({ target: planTable.slug, set: values });
    }
    await tx.insert(discountCodes).values({ code: "20OFF", description: "20% off the first month", percentOff: 20 }).onConflictDoNothing();
    const start = Date.parse("2026-12-26T12:00:00Z");
    for (const [index, item] of source.entries()) {
      const poster = posters[item.slug];
      const values = {
        name: item.name, sortName: sortName(item.name), kind: item.kind, year: item.year, tagline: item.tagline ?? null, synopsis: item.synopsis,
        rating: item.rating, runtimeMinutes: item.runtimeMinutes, genres: item.genres, director: item.director, cast: item.cast,
        label: item.label ?? null, trailerUrl: item.trailerUrl ?? null, reviewsUrl: item.reviewsUrl ?? null,
        seriesSlug: item.seriesSlug ?? null, seriesName: item.seriesName ?? null, seasonNumber: item.seasonNumber ?? null,
        discNumber: item.discNumber ?? null, episodes: item.episodes ?? null, tmdbId: item.tmdbId ?? null, imdbId: item.imdbId ?? null,
        tvdbId: item.tvdbId ?? null, posterKey: poster?.key ?? null, posterColor: poster?.color ?? null, popularity: item.popularity ?? 0,
        comingSoon: item.comingSoon === true, releaseDate: item.releaseDate ? new Date(`${item.releaseDate}T00:00:00Z`) : null,
        source: item.source ?? "repo", hidden: false, updatedAt: new Date(),
      };
      const addedAt = item.addedAt ? new Date(item.addedAt) : new Date(start - index * 3_600_000);
      const [row] = await tx.insert(titles).values({ slug: item.slug, addedAt, ...values }).onConflictDoUpdate({ target: titles.slug, set: { ...values, addedAt } }).returning({ id: titles.id });
      for (const disc of item.formats) {
        if (!isDiscFormat(disc.format)) throw new Error(`${item.slug}: unknown format ${disc.format}`);
        const facts = { features: disc.features ?? [], replacementCents: disc.replacementCents ?? REPLACEMENT[disc.format]!, previewData: disc.previewData ?? true };
        const [saved] = await tx
          .insert(discs)
          .values({ titleId: row!.id, format: disc.format, ...facts })
          .onConflictDoUpdate({ target: [discs.titleId, discs.format], set: facts })
          .returning({ id: discs.id });
        const [{ have }] = await tx.select({ have: sql<number>`count(*)`.mapWith(Number) }).from(discCopies).where(eq(discCopies.discId, saved!.id));
        // Titles that are not out yet have no copies to rent.
        const missing = (item.comingSoon ? 0 : (disc.copies ?? 3)) - have!;
        for (let i = 0; i < missing; i += 1) {
          for (let made = false; !made; ) {
            made = (await tx.insert(discCopies).values({ discId: saved!.id, code: newDiscCode(), previewData: facts.previewData }).onConflictDoNothing({ target: discCopies.code }).returning({ id: discCopies.id })).length > 0;
          }
        }
      }
    }
  });
  console.log(`Catalog: ${plans.length} plans, ${source.length} titles, ${source.filter((item) => !posters[item.slug]).length} without a poster (not listed).`);
  await closeDb();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
