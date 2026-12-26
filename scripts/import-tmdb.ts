// Fills data/catalog/titles.json with real titles from TMDB: npm run catalog:tmdb
//
// Reads data/catalog/wishlist.json (exact names and years), looks each one up, and refuses every doubtful match. Entries that are not on the
// list stay as they are. Answers are cached in MEDIA_DIR/source/tmdb, so a stopped run goes on where it was and a second run is quick.
// Options: --refresh asks TMDB again, --dry-run writes nothing.
// Then: npm run catalog:images && npm run posters && npm run db:seed && npm run search:index
import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { catalogDir, type SourceTitle } from "./catalog-source";
import { apiBase, readTmdbKey, tmdbClient, TmdbError, type TmdbClient } from "./tmdb/client";
import { choosePoster, mergeEntry, movieCandidate, movieEntry, officialTrailers, seasonEntries, showCandidate, slugOf, type TmdbMovie, type TmdbSeason, type TmdbShow } from "./tmdb/facts";
import { pickMatch, type Match, type Wish } from "./tmdb/match";
import { trailerCheck } from "./tmdb/trailers";

const IMAGES = { include_image_language: "en,null" };
const MOVIE = { append_to_response: "credits,release_dates,videos,images,alternative_titles", ...IMAGES };
const SHOW = { append_to_response: "content_ratings,external_ids,aggregate_credits,videos,images,alternative_titles", ...IMAGES };
const SEASON = { append_to_response: "credits,videos,images", ...IMAGES };

type Report = { refused: string[]; notes: string[]; failed: string[] };
const title = (wish: Wish) => `${wish.name} (${wish.year})${wish.season ? ` season ${wish.season}` : ""}`;

type Trailers = Awaited<ReturnType<typeof trailerCheck>>;

/** Takes out the best trailers that are gone or may not be embedded, until one works. */
async function dropDeadTrailers(entry: TmdbMovie | TmdbShow | TmdbSeason, trailers: Trailers): Promise<void> {
  for (const url of officialTrailers(entry.videos)) {
    if (await trailers.works(url)) return;
    entry.videos!.results = entry.videos!.results!.filter((video) => !url.endsWith(video.key));
  }
}

/** The id to load: the one in the list, or the single film or show that fits. */
async function findId(client: TmdbClient, wish: Wish): Promise<Match> {
  if (wish.tmdbId) return { id: wish.tmdbId };
  if (wish.kind === "movie") {
    const found = await client.get<{ results: TmdbMovie[] }>("/search/movie", { query: wish.name });
    return pickMatch(wish, found.results.map(movieCandidate));
  }
  const found = await client.get<{ results: TmdbShow[] }>("/search/tv", { query: wish.name });
  return pickMatch(wish, found.results.map(showCandidate));
}

/** Name and year are checked on the loaded entry too, so a wrong id in the list cannot slip through. */
async function load(client: TmdbClient, wish: Wish, slug: (id: number) => string, present: SourceTitle[], report: Report, trailers: Trailers): Promise<SourceTitle[]> {
  const found = await findId(client, wish);
  if ("refused" in found) return report.refused.push(`${title(wish)}: ${found.refused}`), [];
  const details = wish.kind === "movie" ? await client.get<TmdbMovie>(`/movie/${found.id}`, MOVIE) : await client.get<TmdbShow>(`/tv/${found.id}`, SHOW);
  const match = pickMatch({ ...wish, tmdbId: found.id }, ["title" in details ? movieCandidate(details) : showCandidate(details)]);
  if ("refused" in match) return report.refused.push(`${title(wish)}: ${match.refused}`), [];
  if (match.note) report.notes.push(`${title(wish)}: ${match.note}`);

  await dropDeadTrailers(details, trailers);
  let entries: SourceTitle[];
  if ("title" in details) entries = [movieEntry(wish, details, slug(details.id))];
  else {
    const season = await client.get<TmdbSeason>(`/tv/${found.id}/season/${wish.season ?? 1}`, SEASON);
    await dropDeadTrailers(season, trailers);
    const series = wish.seriesSlug ?? slugOf(wish.name);
    const known = present.filter((item) => item.seriesSlug === series && item.seasonNumber === season.season_number).length;
    entries = seasonEntries(wish, details, season, series, known);
  }
  if (choosePoster(details).foreign) report.notes.push(`${title(wish)}: only a poster in another language`);
  if (!entries[0]?.poster) report.notes.push(`${title(wish)}: no poster, so it will not be listed`);
  return entries;
}

/** An address never changes once it exists. A second film with the same name gets its year. */
function slugChooser(present: SourceTitle[]) {
  const taken = new Set(present.map((item) => item.slug));
  const byId = new Map(present.filter((item) => item.kind === "movie" && item.tmdbId).map((item) => [item.tmdbId!, item.slug]));
  const chosen = new Map<Wish, string>();
  return (wishes: Wish[]) => {
    for (const wish of wishes.filter((item) => item.kind === "movie")) {
      const known = wish.slug ?? (wish.tmdbId ? byId.get(wish.tmdbId) : undefined);
      const plain = slugOf(wish.name);
      const slug = known ?? (taken.has(plain) ? `${plain}-${wish.year}` : plain);
      if (!known && taken.has(slug)) throw new Error(`Two titles want the address ${slug}. Give one a "slug" in the wishlist.`);
      taken.add(slug);
      chosen.set(wish, slug);
    }
    return (wish: Wish) => (id: number) => (wish.slug ? wish.slug : (byId.get(id) ?? chosen.get(wish)!));
  };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const folder = catalogDir();
  const file = path.join(folder, "titles.json");
  const wishes = JSON.parse(await readFile(path.join(folder, "wishlist.json"), "utf8")) as Wish[];
  const present = existsSync(file) ? (JSON.parse(await readFile(file, "utf8")) as SourceTitle[]) : [];
  const cacheDir = path.resolve(process.env.MEDIA_DIR ?? "media", "source", "tmdb");
  const client = tmdbClient({ key: await readTmdbKey(), base: apiBase(), cacheDir, refresh: args.has("--refresh"), retryMs: Number(process.env.TMDB_RETRY_MS) || undefined });
  const trailers = await trailerCheck(cacheDir);
  const slugs = slugChooser(present)(wishes);
  const report: Report = { refused: [], notes: [], failed: [] };
  const loaded = new Map<Wish, SourceTitle[]>();

  const queue = [...wishes];
  let stopped: TmdbError | null = null;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let wish = queue.shift(); wish && !stopped; wish = queue.shift()) {
        try {
          loaded.set(wish, await load(client, wish, slugs(wish), present, report, trailers));
        } catch (error) {
          if (error instanceof TmdbError && (error.status === 401 || error.status === 403)) stopped = error;
          else if (error instanceof TmdbError && error.status === 404) report.refused.push(`${title(wish)}: ${error.message}`);
          else report.failed.push(`${title(wish)}: ${error instanceof Error ? error.message : error}`);
        }
      }
    }),
  );
  await trailers.save();
  if (stopped) throw stopped;

  const fresh = new Map(wishes.flatMap((wish) => loaded.get(wish) ?? []).map((entry) => [entry.slug, entry]));
  const bySlug = new Map(present.map((entry) => [entry.slug, entry]));
  const entries = [...new Set([...bySlug.keys(), ...fresh.keys()])].map((slug) => {
    const found = fresh.get(slug);
    if (!found) return bySlug.get(slug)!;
    const { entry, differs } = mergeEntry(bySlug.get(slug), found);
    if (differs.length) report.notes.push(`${slug}: kept ours, ${differs.join("; ")}`);
    return entry;
  });

  if (!args.has("--dry-run")) {
    await writeFile(`${file}.part`, `[\n${entries.map((entry) => ` ${JSON.stringify(entry)}`).join(",\n")}\n]\n`);
    await rename(`${file}.part`, file);
  }
  for (const [name, lines] of Object.entries({ Refused: report.refused, "Not loaded, run again": report.failed, Notes: report.notes })) {
    if (lines.length) console.log(`\n${name} (${lines.length}):\n  ${lines.join("\n  ")}`);
  }
  const listed = entries.filter((entry) => entry.poster);
  console.log(`\nCatalog file: ${entries.length} titles, ${listed.length} with a poster, ${listed.filter((entry) => entry.comingSoon).length} coming soon, ${client.requests} requests to TMDB.`);
  if (report.failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "The import failed.");
  process.exitCode = 1;
});
