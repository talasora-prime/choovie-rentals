// Posters staff uploaded, read from the database by /media/p. Browsers and Cloudflare keep an answer for a year, so this is asked rarely.
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { uploadedPosters } from "@/db/schema";
import { MEDIA_KEY, POSTER_WIDTHS } from "@/lib/media";

/** `name` is the file part of the address, "<key>-<width>.<type>". Null when it is not one of ours, without asking the database for a name that cannot be. */
export async function uploadedPoster(name: string): Promise<Buffer | null> {
  const [, key, size, type] = /^(.+)-(\d{3})\.(avif|webp)$/.exec(name) ?? [];
  const width = POSTER_WIDTHS.find((value) => value === Number(size));
  if (!key || !width || !MEDIA_KEY.test(key) || (type !== "avif" && type !== "webp")) return null;
  const [row] = await db().select({ body: uploadedPosters.body }).from(uploadedPosters).where(and(eq(uploadedPosters.key, key), eq(uploadedPosters.width, width), eq(uploadedPosters.type, type)));
  return row?.body ?? null;
}
