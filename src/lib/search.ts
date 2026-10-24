import Typesense from "typesense";
import { findTitle, searchTitles, titles, type Format, type Title } from "./catalog";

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
    { name: "sound", type: "string" as const, facet: true, optional: true },
    { name: "boutique", type: "string" as const, facet: true, optional: true },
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
    sound: title.sound ?? "",
    boutique: title.boutique ?? "",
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
    sound: typeof document?.sound === "string" ? document.sound : "",
    boutique: typeof document?.boutique === "string" ? document.boutique : "",
    poster: NEUTRAL,
  };
}

/** Typesense when it is configured, including creating the sample index if it is empty. Otherwise the in-memory catalog. */
export async function findTitles(
  query = "",
  format?: string,
  limit = 48,
  client?: SearchClient,
): Promise<{ items: Title[]; total: number }> {
  const size = Number.isFinite(limit) ? Math.min(250, Math.max(1, Math.floor(limit))) : 48;
  if (!process.env.TYPESENSE_API_KEY) {
    const hits = searchTitles(query, format);
    return { items: hits.slice(0, size), total: hits.length };
  }
  try {
    const api = client ?? search();
    if (client) await ensureTitlesIndexed(client);
    else await ensureTitlesReady();
    const q = query.trim();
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
    const items = (res.hits ?? []).flatMap((hit) => {
      const title = toTitle(hit.document as Record<string, unknown> | undefined);
      return title ? [title] : [];
    });
    return { items, total: res.found ?? items.length };
  } catch (error) {
    if (client || process.env.NODE_ENV !== "development") throw error;
    const hits = searchTitles(query, format);
    return { items: hits.slice(0, size), total: hits.length };
  }
}
