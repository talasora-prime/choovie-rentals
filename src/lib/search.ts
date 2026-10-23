import Typesense from "typesense";
import { findTitle, titles, type Format, type Title } from "./catalog";
import { matchesAudience, selectTitles, type Audience, type TitleSearchOptions } from "./coming-soon";

/** The Typesense collection behind the catalog's checkbox and year filters. */
export const titlesCollection = {
  name: "titles",
  fields: [
    { name: "slug", type: "string" as const },
    { name: "name", type: "string" as const },
    { name: "kind", type: "string" as const, facet: true },
    { name: "year", type: "int32" as const, facet: true },
    { name: "formats", type: "string[]" as const, facet: true },
    { name: "genres", type: "string[]" as const, facet: true },
    { name: "rating", type: "string" as const, facet: true },
    { name: "comingSoon", type: "bool" as const, facet: true, optional: true },
    { name: "releaseDate", type: "string" as const, optional: true },
  ],
  default_sorting_field: "year",
};

export function search() {
  return new Typesense.Client({
    nodes: [
      {
        host: process.env.TYPESENSE_HOST ?? "localhost",
        port: Number(process.env.TYPESENSE_PORT ?? 8108),
        protocol: process.env.TYPESENSE_PROTOCOL ?? "http",
      },
    ],
    apiKey: process.env.TYPESENSE_API_KEY ?? "",
    connectionTimeoutSeconds: 5,
  });
}

type SearchClient = ReturnType<typeof search>;

const FORMATS = new Set<string>(["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"]);
const NEUTRAL: [string, string] = ["#2a2552", "#0b0826"];

function httpStatus(err: unknown): number | undefined {
  if (typeof err === "object" && err !== null && "httpStatus" in err) {
    const status = (err as { httpStatus?: unknown }).httpStatus;
    if (typeof status === "number") return status;
  }
  return undefined;
}

function titleDocuments() {
  return titles.map((title) => ({
    slug: title.slug,
    name: title.name,
    kind: title.kind,
    year: title.year,
    formats: title.formats,
    genres: title.genres,
    rating: title.rating,
    comingSoon: title.comingSoon === true,
    ...(title.releaseDate ? { releaseDate: title.releaseDate } : {}),
  }));
}

/**
 * Create the titles collection and load the sample catalog when Typesense has
 * nothing to search. A collection that already has documents is left alone, so
 * a fuller catalog is not replaced on startup.
 */
export async function ensureTitlesIndexed(client: SearchClient = search()): Promise<"ready" | "indexed"> {
  try {
    const info = await client.collections(titlesCollection.name).retrieve();
    if (info.num_documents > 0) return "ready";
  } catch (err) {
    if (httpStatus(err) !== 404) throw err;
    try {
      await client.collections().create(titlesCollection);
    } catch (err) {
      if (httpStatus(err) !== 409) throw err;
    }
  }
  await client.collections(titlesCollection.name).documents().import(titleDocuments(), { action: "upsert" });
  return "indexed";
}

let indexing: Promise<"ready" | "indexed"> | null = null;

/** One index check per process. A failed check is retried on the next search. */
export function ensureTitlesReady(): Promise<"ready" | "indexed"> {
  indexing ??= ensureTitlesIndexed().catch((err) => {
    indexing = null;
    throw err;
  });
  return indexing;
}

function asFormats(values: unknown): Format[] {
  if (!Array.isArray(values)) return [];
  return values.filter((value): value is Format => typeof value === "string" && FORMATS.has(value));
}

function listedReleaseDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function toTitle(document: Record<string, unknown> | undefined): Title | null {
  const slug = typeof document?.slug === "string" ? document.slug : "";
  const name = typeof document?.name === "string" ? document.name : "";
  if (!slug || !name) return null;
  const known = findTitle(slug);
  if (known) return known;
  return {
    slug,
    name,
    kind: document?.kind === "show" ? "show" : "movie",
    year: typeof document?.year === "number" ? document.year : 0,
    synopsis: "",
    rating: typeof document?.rating === "string" ? document.rating : "",
    runtime: "",
    genres: Array.isArray(document?.genres) ? document.genres.filter((genre): genre is string => typeof genre === "string") : [],
    formats: asFormats(document?.formats),
    poster: NEUTRAL,
    comingSoon: document?.comingSoon === true,
    releaseDate: listedReleaseDate(document?.releaseDate),
  };
}

function usesFullResultPass(options: TitleSearchOptions) {
  return Boolean(
    options.formats?.length ||
      options.genres?.length ||
      options.ratings?.length ||
      options.year ||
      options.orderby ||
      options.pageSize ||
      (options.page && options.page > 1),
  );
}

function readHits(res: { hits?: Array<{ document?: unknown }> }) {
  return (res.hits ?? []).flatMap((hit) => {
    const title = toTitle(hit.document as Record<string, unknown> | undefined);
    return title ? [title] : [];
  });
}

/** Typesense when it is configured, including creating the sample index if it is empty. Otherwise the in-memory catalog. */
export async function findTitles(
  query = "",
  format?: string,
  limit = 48,
  client?: SearchClient,
  audience: Audience = "all",
  options: TitleSearchOptions = {},
): Promise<{ items: Title[]; total: number }> {
  const size = Number.isFinite(limit) ? Math.min(250, Math.max(1, Math.floor(limit))) : 48;
  if (!process.env.TYPESENSE_API_KEY) {
    return selectTitles(titles, { query, format, audience, limit: size, ...options });
  }
  const api = client ?? search();
  if (client) await ensureTitlesIndexed(client);
  else await ensureTitlesReady();
  const q = query.trim();
  if (usesFullResultPass(options)) {
    const res = await api.collections(titlesCollection.name).documents().search({
      q: q || "*",
      query_by: "name",
      prefix: true,
      num_typos: q ? 1 : 0,
      per_page: 250,
    });
    // shortcut: a populated Typesense collection is left unchanged, so release-date order and audience run on the fetched hits. Upgrade when that collection can be rebuilt with comingSoon and releaseDate.
    return selectTitles(readHits(res), {
      ...options,
      query,
      format: options.formats?.length ? undefined : format,
      audience,
      limit: size,
    });
  }
  const res = await api
    .collections(titlesCollection.name)
    .documents()
    .search({
      q: q || "*",
      query_by: "name",
      prefix: true,
      num_typos: q ? 1 : 0,
      per_page: size,
      ...(format ? { filter_by: `formats:=\`${format.replaceAll("`", "")}\`` } : {}),
      ...(q ? {} : { sort_by: "year:desc" }),
    });
  const mapped = readHits(res);
  const items = mapped.filter((title) => matchesAudience(title, audience));
  const removed = mapped.length - items.length;
  return { items, total: (res.found ?? mapped.length) - removed };
}
