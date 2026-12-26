// Asks YouTube if a trailer still exists and may be shown on another site. Answers are kept, so each video is asked once.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export async function trailerCheck(cacheDir: string, address = process.env.YOUTUBE_OEMBED ?? "https://www.youtube.com/oembed") {
  const file = path.join(cacheDir, "trailers.json");
  const known: Record<string, boolean> = await readFile(file, "utf8").then(JSON.parse).catch(() => ({}));
  return {
    async works(url: string): Promise<boolean> {
      if (known[url] !== undefined) return known[url];
      const response = await fetch(`${address}?${new URLSearchParams({ format: "json", url })}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
      if (response?.ok) return (known[url] = true);
      if ([400, 401, 403, 404].includes(response?.status ?? 0)) return (known[url] = false);
      return true; // YouTube did not answer: keep the trailer and ask again next time.
    },
    async save() {
      await mkdir(cacheDir, { recursive: true });
      await writeFile(file, JSON.stringify(known));
    },
  };
}
