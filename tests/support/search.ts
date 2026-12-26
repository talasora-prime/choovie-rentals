// The search server of a developer's .env holds a real index, or an old one. Tests never read or change it:
// loading this file switches search off, and useSearchServer() gives a test file its own collection on that server.
import { rebuildSearchIndex } from "../../src/lib/catalog/search-index";
import { resumeTypesense, typesense } from "../../src/lib/catalog/typesense";

const key = process.env.TYPESENSE_API_KEY;
delete process.env.TYPESENSE_API_KEY;

/** Every test file runs in its own process. */
export const TEST_COLLECTION = `choovie_test_${process.pid}`;
process.env.TYPESENSE_COLLECTION = TEST_COLLECTION;

/** For describe's `skip`: a reason when no search server is set up. */
export const noSearchServer = key ? false : "TYPESENSE_API_KEY is not set";

/** Call it in `before`, with the titles in place. Always pair it with leaveSearchServer in `after`. */
export async function useSearchServer(): Promise<void> {
  process.env.TYPESENSE_API_KEY = key;
  resumeTypesense();
  await rebuildSearchIndex();
}

/** Takes away the alias and every collection this file made. */
export async function dropTestIndex(): Promise<void> {
  await typesense(`/aliases/${TEST_COLLECTION}`, { method: "DELETE" }, 10_000);
  const all = (await (await typesense("/collections?exclude_fields=fields", {}, 10_000)).json()) as { name: string }[];
  for (const { name } of all) if (name.startsWith(`${TEST_COLLECTION}_`)) await typesense(`/collections/${name}`, { method: "DELETE" }, 10_000);
}

export async function leaveSearchServer(): Promise<void> {
  await dropTestIndex();
  delete process.env.TYPESENSE_API_KEY;
}
