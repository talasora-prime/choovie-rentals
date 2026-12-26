// The picture people see when a page is shared: the unchanged logo above real posters. Run: node --import tsx scripts/build-share-image.mts
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const LOGO_WIDTH = 560;
const POSTER = { width: 180, height: 270, gap: 18, top: 300 };
const POSTERS = ["toy-story-5", "interstellar", "little-nicky", "the-silence-of-the-lambs", "made", "ice-cream-man"];

const logo = await sharp("public/choovie-logo.svg", { density: 144 }).resize({ width: LOGO_WIDTH }).png().toBuffer();
const rowWidth = POSTERS.length * POSTER.width + (POSTERS.length - 1) * POSTER.gap;
const posters = await Promise.all(
  POSTERS.map(async (slug, index) => ({
    input: await sharp(`data/posters/${slug}.webp`).resize(POSTER.width, POSTER.height).toBuffer(),
    left: Math.round((WIDTH - rowWidth) / 2) + index * (POSTER.width + POSTER.gap),
    top: POSTER.top,
  })),
);
await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: "#020017" } })
  .composite([{ input: logo, left: (WIDTH - LOGO_WIDTH) / 2, top: 110 }, ...posters])
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile("src/app/opengraph-image.jpg");
