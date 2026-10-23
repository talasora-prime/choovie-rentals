// Makes the Typesense titles collection searchable: npm run search:index
// Creates and loads the sample catalog only when the collection is missing or empty.
import { ensureTitlesIndexed } from "../src/lib/search";

async function main() {
  const result = await ensureTitlesIndexed();
  console.log(result === "indexed" ? "Indexed the sample catalog into Typesense." : "Typesense titles collection already has documents.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
