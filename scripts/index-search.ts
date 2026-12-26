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
    // A database error keeps its reason in `cause`; its own message is only the long query.
    const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    console.error(`Search index not built: ${reason instanceof Error ? reason.message : reason}`);
    process.exitCode = 1;
  })
  .finally(closeDb);
