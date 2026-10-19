// Builds the Typesense titles collection from the sample catalog: npm run search:index
import { search, titlesCollection } from "../src/lib/search";
import { titles } from "../src/lib/catalog";

async function main() {
  const client = search();
  await client
    .collections(titlesCollection.name)
    .delete()
    .catch(() => undefined);
  await client.collections().create(titlesCollection);
  await client
    .collections(titlesCollection.name)
    .documents()
    .import(
      titles.map((t) => ({ slug: t.slug, name: t.name, kind: t.kind, year: t.year, formats: t.formats, genres: t.genres, rating: t.rating })),
      { action: "upsert" },
    );
  console.log(`Indexed ${titles.length} titles.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
