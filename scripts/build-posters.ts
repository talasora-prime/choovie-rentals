// Makes our own sized AVIF and WebP posters and backdrops: npm run posters
// Reads data/catalog/titles.json, takes each picture from data/posters and data/backdrops, writes MEDIA_DIR/p and MEDIA_DIR/b
// and records the file keys and spine colour in data/catalog/posters.json. Existing files are kept, so a rerun is quick. No network.
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { BACKDROP_WIDTHS, POSTER_WIDTHS } from "../src/lib/media";
import { pictureKey as keyFor, sizedPicture, spineColor } from "../src/lib/pictures";
import { catalogDir, repoImage, type PosterRecord, type SourceImage, type SourceTitle } from "./catalog-source";

const media = path.resolve(process.env.MEDIA_DIR ?? "media");
const list = path.resolve(catalogDir(), "posters.json");
async function original(source: SourceImage, kind: "poster" | "backdrop"): Promise<Buffer> {
  const file = source.tmdb ? repoImage(kind, source.tmdb) : path.join("data/posters", path.basename(source.file ?? ""));
  return readFile(file).catch(() => {
    throw new Error(`${file} is missing. Run npm run catalog:images`);
  });
}

const busy = new Map<string, Promise<number>>();

/** Writes the missing sizes of one picture. Discs of one season share a file, so the same key is only made once. */
function writeSizes(folder: "p" | "b", key: string, image: Buffer, widths: readonly number[], ratio: number): Promise<number> {
  const running = busy.get(key);
  if (running) return running.then(() => 0);
  const work = (async () => {
    let made = 0;
    for (const width of widths) {
      for (const type of ["avif", "webp"] as const) {
        const file = path.join(media, folder, `${key}-${width}.${type}`);
        if (existsSync(file)) continue;
        await writeFile(`${file}.part`, await sizedPicture(image, width, ratio, type));
        await rename(`${file}.part`, file);
        made += 1;
      }
    }
    return made;
  })();
  busy.set(key, work);
  return work;
}

async function main() {
  await Promise.all(["p", "b"].map((folder) => mkdir(path.join(media, folder), { recursive: true })));
  const titles = JSON.parse(await readFile(path.join(catalogDir(), "titles.json"), "utf8")) as SourceTitle[];
  const records: Record<string, PosterRecord> = existsSync(list) ? JSON.parse(await readFile(list, "utf8")) : {};
  const known = new Set(titles.map((title) => title.slug));
  for (const slug of Object.keys(records)) if (!known.has(slug)) delete records[slug];
  const failures: string[] = [];
  const warnings: string[] = [];
  let made = 0;

  async function poster(title: SourceTitle): Promise<void> {
    if (!title.poster) return void failures.push(`${title.slug}: no poster`);
    const image = await original(title.poster, "poster");
    const key = keyFor(title.seriesSlug ? `${title.seriesSlug}-s${title.seasonNumber}` : title.slug, image);
    const more = await writeSizes("p", key, image, POSTER_WIDTHS, 1.5); // Not `+= await`: other workers count meanwhile.
    made += more;
    if (records[title.slug]?.key !== key) records[title.slug] = { ...records[title.slug], key, color: await spineColor(image) };
  }

  async function backdrop(title: SourceTitle): Promise<void> {
    const record = records[title.slug];
    if (!record) return;
    delete record.backdrop;
    if (!title.backdrop) return;
    const image = await original(title.backdrop, "backdrop");
    const key = keyFor(title.seriesSlug ?? title.slug, image);
    const more = await writeSizes("b", key, image, BACKDROP_WIDTHS, 9 / 16); // Not `+= await`: other workers count meanwhile.
    made += more;
    record.backdrop = key;
  }

  const queue = [...titles];
  await Promise.all(
    Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
      for (let title = queue.shift(); title; title = queue.shift()) {
        const slug = title.slug;
        const reason = (error: unknown) => `${slug}: ${error instanceof Error ? error.message : error}`;
        await poster(title).catch((error) => failures.push(reason(error)));
        // A page works without a backdrop, so a missing one does not fail the run.
        await backdrop(title).catch((error) => warnings.push(reason(error)));
      }
    }),
  );
  await writeFile(list, `${JSON.stringify(Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
  const backdrops = Object.values(records).filter((record) => record.backdrop).length;
  console.log(`Posters: ${Object.keys(records).length} titles, ${backdrops} backdrops, ${made} new files, ${failures.length} failures.`);
  for (const line of [...failures, ...warnings.map((text) => `(backdrop) ${text}`)]) console.error(line);
  if (failures.length) process.exit(1);
}

main();
