// Makes our own sized AVIF and WebP posters: npm run posters
// Reads data/catalog/titles.json, takes each poster from data/posters or TMDB's image server, writes MEDIA_DIR/p
// and records the file key and spine colour in data/catalog/posters.json. Existing files are kept, so a rerun is quick.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { POSTER_WIDTHS } from "../src/lib/media";

type Source = { slug: string; seriesSlug?: string; seasonNumber?: number; poster?: { file?: string; tmdb?: string } };
export type PosterRecord = { key: string; color: string };

const media = path.resolve(process.env.MEDIA_DIR ?? "media");
const cache = path.resolve(process.env.POSTER_CACHE_DIR ?? path.join(media, "source"));
const list = path.resolve("data/catalog/posters.json");

async function original(source: NonNullable<Source["poster"]>): Promise<Buffer> {
  if (source.file) return readFile(path.join("data/posters", path.basename(source.file)));
  if (!source.tmdb || !/^\/[A-Za-z0-9]+\.(jpg|png)$/.test(source.tmdb)) throw new Error(`Not a TMDB image path: ${source.tmdb}`);
  const saved = path.join(cache, source.tmdb.slice(1));
  if (existsSync(saved)) return readFile(saved);
  const response = await fetch(`https://image.tmdb.org/t/p/w780${source.tmdb}`);
  if (!response.ok) throw new Error(`TMDB image answered ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  await writeFile(saved, body);
  return body;
}

/** The poster's strongest colour, darkened until white text on it passes AA (relative luminance 0.12 or less). */
async function spineColor(image: Buffer): Promise<string> {
  const { data, info } = await sharp(image).resize(48, 72, { fit: "cover" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const buckets = new Map<string, { weight: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (max < 36) continue;
    const weight = 0.15 + (chroma / 255) * 2;
    const key = `${r >> 5}${g >> 5}${b >> 5}`;
    const bucket = buckets.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 };
    bucket.weight += weight;
    bucket.r += r * weight;
    bucket.g += g * weight;
    bucket.b += b * weight;
    buckets.set(key, bucket);
  }
  const best = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
  let rgb = best ? [best.r / best.weight, best.g / best.weight, best.b / best.weight] : [26, 24, 40];
  const linear = (value: number) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = () => 0.2126 * linear(rgb[0]!) + 0.7152 * linear(rgb[1]!) + 0.0722 * linear(rgb[2]!);
  while (luminance() > 0.12) rgb = rgb.map((value) => value * 0.94);
  return `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

async function main() {
  await Promise.all([mkdir(path.join(media, "p"), { recursive: true }), mkdir(cache, { recursive: true })]);
  const titles = JSON.parse(await readFile("data/catalog/titles.json", "utf8")) as Source[];
  const records: Record<string, PosterRecord> = existsSync(list) ? JSON.parse(await readFile(list, "utf8")) : {};
  const known = new Set(titles.map((title) => title.slug));
  for (const slug of Object.keys(records)) if (!known.has(slug)) delete records[slug];
  const failures: string[] = [];
  let made = 0;
  const queue = [...titles];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let title = queue.shift(); title; title = queue.shift()) {
        if (!title.poster) {
          failures.push(`${title.slug}: no poster`);
          continue;
        }
        try {
          const image = await original(title.poster);
          // Discs of one season share one file.
          const stem = title.seriesSlug ? `${title.seriesSlug}-s${title.seasonNumber}` : title.slug;
          const key = `${stem}-${createHash("sha256").update(image).digest("hex").slice(0, 8)}`;
          const files = POSTER_WIDTHS.flatMap((width) => (["avif", "webp"] as const).map((type) => ({ width, type, file: path.join(media, "p", `${key}-${width}.${type}`) })));
          for (const { width, type, file } of files.filter((item) => !existsSync(item.file))) {
            const sized = sharp(image).resize(width, width * 1.5, { fit: "cover", position: "centre" });
            await writeFile(file, await (type === "avif" ? sized.avif({ quality: 52, effort: 4 }) : sized.webp({ quality: 78 })).toBuffer());
            made += 1;
          }
          if (records[title.slug]?.key !== key) records[title.slug] = { key, color: await spineColor(image) };
        } catch (error) {
          failures.push(`${title.slug}: ${error instanceof Error ? error.message : error}`);
        }
      }
    }),
  );
  await writeFile(list, `${JSON.stringify(Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
  console.log(`Posters: ${Object.keys(records).length} titles, ${made} new files, ${failures.length} failures.`);
  for (const failure of failures) console.error(failure);
  if (failures.length) process.exit(1);
}

main();
