// Builds the search index from Postgres: npm run search:index. Run it after npm run db:seed. Safe on a live site.
import { closeDb } from "../src/db";
import { rebuildSearchIndex } from "../src/lib/catalog/search-index";

async function main() {
  if (!process.env.TYPESENSE_API_KEY) throw new Error("TYPESENSE_API_KEY is not set. Search uses Postgres.");
  const { collection, count } = await rebuildSearchIndex();
  console.log(`Search: ${count} titles in ${collection}.`);
}

main()
  .catch((error) => {
    console.error(`Search index not built: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(closeDb);
