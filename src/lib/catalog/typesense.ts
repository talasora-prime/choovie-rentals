// The small part of Typesense we use, over plain HTTP. Server only.
const TIMEOUT_MS = 400;
const PAUSE_MS = 30_000;
const PAGE = 250;
const PAGES = 4;

let pausedUntil = 0;

export const collectionAlias = () => process.env.TYPESENSE_COLLECTION || "titles";
export const typesenseReady = () => Boolean(process.env.TYPESENSE_API_KEY);

export async function typesense(path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS): Promise<Response> {
  const { TYPESENSE_PROTOCOL = "http", TYPESENSE_HOST = "localhost", TYPESENSE_PORT = "8108", TYPESENSE_API_KEY = "" } = process.env;
  return fetch(`${TYPESENSE_PROTOCOL}://${TYPESENSE_HOST}:${TYPESENSE_PORT}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "X-TYPESENSE-API-KEY": TYPESENSE_API_KEY, "Content-Type": "application/json", ...init.headers },
  });
}

/** One log line, then Postgres answers alone for half a minute, so a dead search server never slows every visitor down. */
function pause(reason: string): null {
  pausedUntil = Date.now() + PAUSE_MS;
  console.warn(`Search: Typesense is not used (${reason}). Postgres answers for the next ${PAUSE_MS / 1000} seconds.`);
  return null;
}

/** For tests. */
export function resumeTypesense(): void {
  pausedUntil = 0;
}

type SearchResult = { found?: number; out_of?: number; hits?: { document: { slug: string } }[]; error?: string };

/**
 * The slugs that fit the words, best first, at most 1000. Null when Typesense cannot answer.
 * It only finds and ranks. Filters, counts, sorting and stock come from Postgres, so they are always right even when the index is old.
 */
export async function matchingSlugs(q: string): Promise<string[] | null> {
  if (Date.now() < pausedUntil) return null;
  if (!typesenseReady()) return pause("TYPESENSE_API_KEY is not set");
  const search = {
    collection: collectionAlias(),
    q: q.toWellFormed(), // A cut emoji is half a character, which Typesense refuses with an error.
    query_by: "name,plain,director,cast,label,genres",
    query_by_weights: "10,8,4,4,2,1",
    prefix: "true,true,true,true,true,false",
    num_typos: "2,2,2,2,1,1",
    min_len_1typo: 4,
    min_len_2typo: 7,
    split_join_tokens: "fallback",
    drop_tokens_threshold: 1,
    sort_by: "_text_match(buckets: 10):desc,popularity:desc,disc_order:asc",
    include_fields: "slug",
    highlight_fields: "none",
    per_page: PAGE,
  };
  const ask = async (pages: number[]) => {
    const response = await typesense("/multi_search", { method: "POST", body: JSON.stringify({ searches: pages.map((page) => ({ ...search, page })) }) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { results } = (await response.json()) as { results: SearchResult[] };
    const failed = results.find((result) => result.error);
    if (failed) throw new Error(failed.error);
    return results;
  };
  try {
    const [first] = await ask([1]);
    if (!first?.out_of) return pause("the index is empty");
    const more = Math.min(PAGES, Math.ceil((first.found ?? 0) / PAGE));
    const rest = more > 1 ? await ask(Array.from({ length: more - 1 }, (_, index) => index + 2)) : [];
    return [first, ...rest].flatMap((result) => (result.hits ?? []).map((hit) => hit.document.slug));
  } catch (error) {
    return pause(error instanceof Error ? error.message : "no answer");
  }
}
