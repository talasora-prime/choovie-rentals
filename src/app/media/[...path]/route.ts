import { open } from "node:fs/promises";
import path from "node:path";

const FILE = /^[a-z0-9][a-z0-9-]{0,140}\.(avif|webp)$/;
const TYPES = { avif: "image/avif", webp: "image/webp" } as const;

export function mediaDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.MEDIA_DIR ?? "media");
}

/** Sized posters (/media/p) and backdrops (/media/b). Names carry a hash, so browsers and Cloudflare keep them for a year. */
export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const parts = (await context.params).path;
  const [folder, name] = parts;
  const match = parts.length === 2 && (folder === "p" || folder === "b") ? FILE.exec(name!) : null;
  if (!match) return new Response("Not found", { status: 404 });
  let file;
  try {
    file = await open(path.join(mediaDir(), folder!, name!));
    const body = await file.readFile();
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": TYPES[match[1] as keyof typeof TYPES],
        "Content-Length": String(body.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  } finally {
    await file?.close();
  }
}
