// CI only: writes one plain picture under every poster and backdrop name in data/catalog/posters.json, so pages have images without
// downloading or resizing hundreds of real ones. Usage: node --import tsx e2e/test-posters.mts <MEDIA_DIR>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BACKDROP_WIDTHS, POSTER_WIDTHS } from "../src/lib/media";

type Entry = { key: string; backdrop?: string | null };
const media = process.argv[2] ?? "media";
const entries = Object.values(JSON.parse(await readFile("data/catalog/posters.json", "utf8")) as Record<string, Entry>);

async function fill(folder: string, keys: string[], widths: readonly number[], shape: number): Promise<void> {
  await mkdir(path.join(media, folder), { recursive: true });
  for (const width of widths) {
    const picture = sharp({ create: { width, height: Math.round(width * shape), channels: 3, background: "#334466" } });
    for (const type of ["avif", "webp"] as const) {
      const file = await picture.clone().toFormat(type).toBuffer();
      await Promise.all(keys.map((key) => writeFile(path.join(media, folder, `${key}-${width}.${type}`), file)));
    }
  }
  console.log(`${keys.length} test pictures in ${path.join(media, folder)}`);
}

await fill("p", entries.map((entry) => entry.key), POSTER_WIDTHS, 1.5);
await fill("b", entries.flatMap((entry) => entry.backdrop ?? []), BACKDROP_WIDTHS, 9 / 16);
