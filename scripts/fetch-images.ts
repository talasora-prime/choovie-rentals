// Brings TMDB's posters and backdrops into the repo once: npm run catalog:images
// Writes data/posters/tmdb and data/backdrops as one optimised AVIF each, so building and running the site never needs TMDB.
// Files that exist are kept, files no title uses any more are removed. The downloads stay in MEDIA_DIR/source.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { catalogDir, repoImage, type SourceTitle } from "./catalog-source";

const cache = path.resolve(process.env.MEDIA_DIR ?? "media", "source");
const KINDS = {
  poster: { size: "w780", width: 780, height: 1170, quality: 45 },
  backdrop: { size: "w1280", width: 1280, height: 720, quality: 45 },
} as const;
type Kind = keyof typeof KINDS;

async function download(kind: Kind, name: string): Promise<Buffer> {
  const saved = path.join(cache, name.slice(1));
  if (existsSync(saved)) return readFile(saved);
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`https://image.tmdb.org/t/p/${KINDS[kind].size}${name}`, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (response?.ok) {
      const body = Buffer.from(await response.arrayBuffer());
      await writeFile(`${saved}.part`, body);
      await rename(`${saved}.part`, saved);
      return body;
    }
    if (attempt === 3 || response?.status === 404) throw new Error(`TMDB image ${name} answered ${response?.status ?? "nothing"}`);
    await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
  }
}

async function main() {
  const titles = JSON.parse(await readFile(path.join(catalogDir(), "titles.json"), "utf8")) as SourceTitle[];
  const wanted = new Map<string, { kind: Kind; name: string }>();
  for (const title of titles) {
    for (const kind of ["poster", "backdrop"] as const) {
      const name = title[kind]?.tmdb;
      if (name) wanted.set(repoImage(kind, name), { kind, name });
    }
  }
  const folders = [...new Set([...wanted.keys(), repoImage("poster", "/x.jpg"), repoImage("backdrop", "/x.jpg")].map((file) => path.dirname(file)))];
  await Promise.all([cache, ...folders].map((folder) => mkdir(folder, { recursive: true })));
  let made = 0;
  const failures: string[] = [];
  const queue = [...wanted].filter(([file]) => !existsSync(file));
  await Promise.all(
    Array.from({ length: Math.min(8, availableParallelism()) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [file, { kind, name }] = next;
        const { width, height, quality } = KINDS[kind];
        try {
          const image = sharp(await download(kind, name)).resize(width, height, { fit: "cover" });
          await writeFile(`${file}.part`, await image.avif({ quality, effort: 2 }).toBuffer());
          await rename(`${file}.part`, file);
          made += 1;
        } catch (error) {
          failures.push(error instanceof Error ? error.message : String(error));
        }
      }
    }),
  );
  let removed = 0;
  let bytes = 0;
  for (const folder of folders) {
    for (const name of await readdir(folder)) {
      const file = path.join(folder, name);
      if (wanted.has(file)) bytes += (await stat(file)).size;
      else {
        await rm(file);
        removed += 1;
      }
    }
  }
  console.log(`Images: ${wanted.size} used, ${made} new, ${removed} removed, ${(bytes / 1e6).toFixed(1)} MB in the repo, ${failures.length} failures.`);
  for (const failure of failures) console.error(failure);
  if (failures.length) process.exit(1);
}

main();
