import Typesense from "typesense";
import { findTitle, titles, type Format, type Title } from "./catalog";
import {
  calendarReleaseDate,
  isDefaultYear,
  normalizeSort,
  parseYearRange,
  releaseOrdinal,
  selectTitles,
  type Audience,
  type TitleSearchOptions,
} from "./coming-soon";

/** The Typesense collection behind the catalog's checkbox and year filters. */
export const titlesCollection = {
  name: "titles",
  fields: [
    { name: "slug", type: "string" as const, sort: true },
    { name: "name", type: "string" as const, sort: true },
    { name: "kind", type: "string" as const, facet: true },
    { name: "year", type: "int32" as const, facet: true },
    { name: "formats", type: "string[]" as const, facet: true },
    { name: "genres", type: "string[]" as const, facet: true },
    { name: "rating", type: "string" as const, facet: true },
    { name: "comingSoon", type: "bool" as const, facet: true, optional: true },
    { name: "releaseDate", type: "string" as const, optional: true },
    // Set only for a real calendar date. Missing values sort last, so impossible dates stay undated.
    { name: "releaseOrdinal", type: "int64" as const, optional: true },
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
return titles.map((title) => {
    const releaseDate = calendarReleaseDate(title.releaseDate);
    const ordinal = releaseOrdinal(title.releaseDate);
    return {
      slug: title.slug,
      name: title.name,
      kind: title.kind,
      year: title.year,
      formats: title.formats,
      genres: title.genres,
      rating: title.rating,
      comingSoon: title.comingSoon === true,
      sound: title.sound ?? "",
      boutique: title.boutique ?? "",
      ...(releaseDate && ordinal !== null ? { releaseDate, releaseOrdinal: ordinal } : {}),
    };
  });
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
  return typeof value === "string" ? calendarReleaseDate(value) : null;
}

type CollectionField = { name?: string };

function quoteFilter(value: string) {
  return `\`${value.replaceAll("`", "")}\``;
}

function fieldNames(fields: CollectionField[]) {
  return new Set(fields.flatMap((field) => (field.name ? [field.name] : [])));
}

async function indexedFields(api: SearchClient) {
  const info = await api.collections(titlesCollection.name).retrieve();
  return fieldNames((info as { fields?: CollectionField[] }).fields ?? []);
}

function filterClause(format: string | undefined, audience: Audience, options: TitleSearchOptions, fields: Set<string>) {
  const parts: string[] = [];
  const formats = options.formats?.length ? options.formats : format ? [format] : [];
  if (formats.length) parts.push(`formats:=[${formats.map(quoteFilter).join(",")}]`);
  if (options.genres?.length) parts.push(`genres:=[${options.genres.map(quoteFilter).join(",")}]`);
  if (options.ratings?.length) parts.push(`rating:=[${options.ratings.map(quoteFilter).join(",")}]`);
  const year = isDefaultYear(options.year) ? null : parseYearRange(options.year);
  if (year && year.from <= year.to) parts.push(`year:>=${year.from} && year:<=${year.to}`);
  if (year && year.from > year.to) parts.push("year:=-1");
  if (audience === "coming-soon") {
    if (!fields.has("comingSoon")) {
      throw new Error(
        "The titles collection has no comingSoon field. The existing collection was left unchanged, so Coming soon cannot be filtered until that field is indexed.",
      );
    }
    parts.push("comingSoon:=true");
  } else if (audience === "movies" && fields.has("comingSoon")) {
    parts.push("comingSoon:!=true");
  }
  return parts.join(" && ");
}

function sortClause(orderby: string | undefined, query: string, fields: Set<string>) {
  const tie = fields.has("slug") ? ",slug:asc" : "";
  if (!orderby) return query.trim() ? undefined : "year:desc";
  const sort = normalizeSort(orderby);
  if (sort === "name") return `name:asc${tie}`;
  if (sort === "release-year-asc") return `year:asc${tie}`;
  if (sort === "release-date-asc" || sort === "release-date-desc") {
    const direction = sort === "release-date-asc" ? "asc" : "desc";
    const key = fields.has("releaseOrdinal") ? "releaseOrdinal" : fields.has("releaseDate") ? "releaseDate" : "";
    if (!key) {
      throw new Error(
        "The titles collection has no release date field. The existing collection was left unchanged, so release-date order is unavailable until that field is indexed.",
      );
    }
    return `${key}(missing_values: last):${direction}${tie}`;
  }
  return `year:desc${tie}`;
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
    comingSoon: document?.comingSoon === true,
    releaseDate: listedReleaseDate(document?.releaseDate),
  };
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
  try {
    const api = client ?? search();
    if (client) await ensureTitlesIndexed(client);
    else await ensureTitlesReady();
    const fields = await indexedFields(api);
    const q = query.trim();
    const paging = Boolean(options.pageSize && options.pageSize > 0);
    const perPage = paging ? Math.min(250, Math.max(1, Math.floor(options.pageSize ?? size))) : size;
    const page = paging ? Math.max(1, Math.floor(options.page && Number.isFinite(options.page) ? options.page : 1)) : 1;
    const filterBy = filterClause(format, audience, options, fields);
    const sortBy = sortClause(options.orderby, q, fields);
    const res = await api.collections(titlesCollection.name).documents().search({
      q: q || "*",
      query_by: "name",
      prefix: true,
      num_typos: q ? 1 : 0,
      per_page: perPage,
      page,
      ...(filterBy ? { filter_by: filterBy } : {}),
      ...(sortBy ? { sort_by: sortBy } : {}),
    });
    const items = readHits(res);
    return { items, total: res.found ?? items.length };
  } catch (error) {
    if (client || process.env.NODE_ENV !== "development") throw error;
    return selectTitles(titles, { query, format, audience, limit: size, ...options });
  }
}
