// Side-by-side pictures: original, first team, new. One sheet per page and size, from the files in shots/.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { PAGES, SITES, SITE_NAMES, WIDTHS, type SiteName, type Width } from "./common";

const LIMIT = 250_000;
const GAP = 16;
const BAR = 44;
const COLUMN: Record<Width, number> = { 390: 390, 1440: 720 };

const text = (words: string, width: number, height: number) =>
  Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><text x="${width / 2}" y="${height / 2 + 7}" font-family="sans-serif" font-size="20" font-weight="700" fill="#111" text-anchor="middle">${words}</text></svg>`);

async function sheet(out: string, page: string, size: Width) {
  const width = COLUMN[size];
  const columns = await Promise.all(SITE_NAMES.map(async (site: SiteName) => {
    const file = join(out, "shots", site, `${page}-${size}.webp`);
    if (!existsSync(file)) return { site, picture: text("no picture yet", width, 300), height: 300 };
    const { data, info } = await sharp(file).resize({ width }).png().toBuffer({ resolveWithObject: true });
    return { site, picture: data, height: info.height };
  }));
  const height = Math.max(...columns.map((c) => c.height)) + BAR;
  const canvas = sharp({ create: { width: width * columns.length + GAP * (columns.length - 1), height, channels: 3, background: "#f2f2f2" } }).composite(
    columns.flatMap((c, i) => [
      { input: text(`${SITES[c.site]}: ${page}, ${size} px`, width, BAR), left: i * (width + GAP), top: 0 },
      { input: c.picture, left: i * (width + GAP), top: BAR },
    ]),
  );
  const raw = await canvas.png().toBuffer();
  for (let quality = 80; quality >= 30; quality -= 10) {
    const webp = await sharp(raw).webp({ quality }).toBuffer();
    if (webp.length >= LIMIT) continue;
    return writeFile(join(out, "side-by-side", `${page}-${size}.webp`), webp);
  }
  throw new Error(`${page}-${size}: the sheet stays over ${LIMIT} bytes`);
}

export async function makeSheets(out: string) {
  await mkdir(join(out, "side-by-side"), { recursive: true });
  await Promise.all(PAGES.flatMap((p) => WIDTHS.map((size) => sheet(out, p.name, size))));
}
