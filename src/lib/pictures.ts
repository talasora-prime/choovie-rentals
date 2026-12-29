// Turns one picture into the sizes /media serves. For scripts/build-posters.ts and for posters staff upload. Server only: sharp is native code.
import { createHash } from "node:crypto";
import sharp from "sharp";

export const pictureKey = (stem: string, image: Buffer) => `${stem}-${createHash("sha256").update(image).digest("hex").slice(0, 8)}`;

/** `ratio` is height by width. What does not fit is cut off at the sides or at top and bottom. */
export function sizedPicture(image: Buffer, width: number, ratio: number, type: "avif" | "webp"): Promise<Buffer> {
  const sized = sharp(image).resize(width, Math.round(width * ratio), { fit: "cover", position: "centre" });
  return (type === "avif" ? sized.avif({ quality: 52, effort: 2 }) : sized.webp({ quality: 78 })).toBuffer();
}

/** The poster's strongest colour, darkened until white text on it passes AA (relative luminance 0.12 or less). */
export async function spineColor(image: Buffer): Promise<string> {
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
