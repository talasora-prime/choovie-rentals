// A poster that staff upload: checked, cut to 2:3, made in every size the shop asks for, and saved in the database.
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { titles, uploadedPosters } from "@/db/schema";
import { audit } from "@/lib/audit";
import { titleChanged } from "@/lib/catalog/search-index";
import { now } from "@/lib/clock";
import { POSTER_WIDTHS } from "@/lib/media";
import { pictureKey, sizedPicture, spineColor } from "@/lib/pictures";
import { change, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";

/** The form makes the picture smaller before it sends it, so an honest one is far below this. */
export const MOST_POSTER_BYTES = 950_000;
const LEAST_WIDTH = 300;
const TYPES = ["jpeg", "png", "webp", "heif"];
const no = (message: string): No => ({ ok: false, message });

/** The picture turned the right way up and without the camera's notes in it, or the reason why not. */
async function readPicture(bytes: Buffer): Promise<{ ok: true; image: Buffer } | No> {
  if (bytes.length === 0) return no("Choose a picture first.");
  if (bytes.length > MOST_POSTER_BYTES) return no("This picture is too big. Save it smaller and try again.");
  try {
    const picture = sharp(bytes, { limitInputPixels: 40_000_000 });
    const { format } = await picture.metadata();
    if (!TYPES.includes(format ?? "")) return no("Use a JPG, PNG or WebP picture.");
    const { data, info } = await picture.rotate().flatten({ background: "#000" }).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
    const ratio = info.height / info.width;
    if (info.width < LEAST_WIDTH) return no(`This picture is only ${info.width} pixels wide, so it would look blurry. Use one of at least ${LEAST_WIDTH}, better 780.`);
    if (ratio < 1.25 || ratio > 1.8) return no("A poster stands upright, about 2 wide and 3 high. Cut this picture to that shape first.");
    return { ok: true, image: data };
  } catch {
    return no("This file is not a picture we can read. Use a JPG, PNG or WebP picture.");
  }
}

/** All discs of a season that show the same picture get the new one together. */
export async function setPoster(actor: Actor, input: { titleId: string; picture: Buffer }, database: Database = db()): Promise<Done | No> {
  const [title] = isId(input.titleId) ? await database.select({ id: titles.id, slug: titles.slug, seriesSlug: titles.seriesSlug, seasonNumber: titles.seasonNumber }).from(titles).where(eq(titles.id, input.titleId)) : [];
  if (!title) return no("This title does not exist.");
  const picture = await readPicture(input.picture);
  if (!picture.ok) return picture;
  // The slow part, before the transaction, so no row is locked meanwhile.
  const key = pictureKey(title.seriesSlug ? `${title.seriesSlug}-s${title.seasonNumber}` : title.slug, picture.image);
  const color = await spineColor(picture.image);
  const rows = await Promise.all(POSTER_WIDTHS.flatMap((width) => (["avif", "webp"] as const).map(async (type) => ({ key, width, type, body: await sizedPicture(picture.image, width, 1.5, type) }))));

  let changed: string[] = [];
  const result = await change(database, async (tx): Promise<Done> => {
    const [before] = await tx.select({ posterKey: titles.posterKey, hidden: titles.hidden, name: titles.name }).from(titles).where(eq(titles.id, title.id)).for("update");
    if (!before) throw new Refused("This title does not exist.");
    if (before.posterKey === key) return { ok: true, repeat: true, message: "This poster is already there." };
    await tx.insert(uploadedPosters).values(rows).onConflictDoNothing();
    const together = title.seriesSlug
      ? and(eq(titles.seriesSlug, title.seriesSlug), sql`${titles.seasonNumber} is not distinct from ${title.seasonNumber}`, sql`${titles.posterKey} is not distinct from ${before.posterKey}`)
      : eq(titles.id, title.id);
    const saved = await tx.update(titles).set({ posterKey: key, posterColor: color, updatedAt: now() }).where(together).returning({ id: titles.id, name: titles.name });
    // The catalog import reads this and leaves the poster alone.
    for (const { id, name } of saved) await audit(tx, { actorId: actor.id, action: "title.edited", entity: "title", entityId: id, data: { title: name, changed: ["posterKey", "posterColor"] } });
    changed = saved.map(({ id }) => id);
    const others = saved.length > 1 ? ` All ${saved.length} discs of this season show it.` : "";
    return { ok: true, message: `Poster saved.${others}${before.posterKey || before.hidden ? "" : ` ${before.name} is in the shop now.`}` };
  });
  for (const id of changed) await titleChanged(id);
  return result;
}
