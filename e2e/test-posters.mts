// CI only: writes one plain picture under every poster name in data/catalog/posters.json, so pages have images without
// downloading or resizing hundreds of real ones. Usage: node --import tsx e2e/test-posters.mts <MEDIA_DIR>
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { POSTER_WIDTHS } from "../src/lib/media";

const folder = path.join(process.argv[2] ?? "media", "p");
await mkdir(folder, { recursive: true });
const posters = JSON.parse(await readFile("data/catalog/posters.json", "utf8")) as Record<string, { key: string }>;
for (const width of POSTER_WIDTHS) {
  const picture = sharp({ create: { width, height: width * 1.5, channels: 3, background: "#334466" } });
  for (const type of ["avif", "webp"] as const) {
    const file = await picture.clone().toFormat(type).toBuffer();
    await Promise.all(Object.values(posters).map(({ key }) => writeFile(path.join(folder, `${key}-${width}.${type}`), file)));
  }
}
console.log(`${Object.keys(posters).length} test posters in ${folder}`);
