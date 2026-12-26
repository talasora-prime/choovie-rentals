import Typesense from "typesense";
import { CATALOG_ONLY_FORMATS, findTitle, titles, type Format, type Title } from "./catalog";
import {
  calendarReleaseDate,
  normalizeSort,
  releaseOrdinal,
  selectTitles,
  yearFilter,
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

export type CatalogFailureCode = "unavailable" | "not-ready" | "incompatible";

/** A configured catalog failure. Callers must not replace it with sample titles. */
export class CatalogError extends Error {
  readonly code: CatalogFailureCode;

  constructor(code: CatalogFailureCode, message: string) {
    super(message);
    this.name = "CatalogError";
    this.code = code;
  }
}

const OPTIONAL_TITLE_FIELDS = [
  { name: "comingSoon", type: "bool" as const, facet: true, optional: true },
  { name: "releaseDate", type: "string" as const, optional: true },
  { name: "releaseOrdinal", type: "int64" as const, optional: true },
];

/** Fields to add. Never drops a field or a document. An empty list means the schema already has them. */
export function planTitleFieldUpgrade(fields: CollectionField[]) {
  const present = fieldNames(fields);
  return OPTIONAL_TITLE_FIELDS.filter((field) => !present.has(field.name));
}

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
      formats: [...title.formats, ...(title.catalogFormats ?? [])],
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
 * nothing to search. Existing collections receive missing optional fields, so
 * a fuller catalog is not replaced on startup. Legacy name and slug fields are
 * reindexed with sorting enabled while preserving their other settings.
 */
export async function ensureTitlesIndexed(client: SearchClient = search()): Promise<"ready" | "indexed"> {
  const collection = client.collections(titlesCollection.name);

  let info: Awaited<ReturnType<typeof collection.retrieve>> | undefined;
  try {
    info = await collection.retrieve();
  } catch (err) {
    if (httpStatus(err) !== 404) throw err;

    try {
      await client.collections().create(titlesCollection);
    } catch (err) {
      if (httpStatus(err) !== 409) throw err;
    }
  }

  if (info) {
    const missingFields = planTitleFieldUpgrade(info.fields ?? []);
    if (missingFields.length > 0) {
      await collection.update({ fields: missingFields });
    }

    for (const name of ["slug", "name"]) {
      const field = info.fields?.find((field) => field.name === name);
      if (field && field.sort !== true) {
        // Drop and re-add in one request: stored values survive and are reindexed.
        await collection.update({
          fields: [
            { name, drop: true },
            { ...field, sort: true },
          ],
        });
      }
    }

    if (info.num_documents > 0) return "ready";
  }

  const results = await collection.documents().import(
    titleDocuments(),
    { action: "upsert" },
  );

  const failures = results.filter((result) => !result.success);
  if (failures.length) {
    throw new Error(`Failed to index ${failures.length} titles.`);
  }

  return "indexed";
}

const CATALOG_FORMAT_LABELS = new Set<string>(CATALOG_ONLY_FORMATS);

function splitFormats(values: unknown): { formats: Format[]; catalogFormats: string[] } {
  if (!Array.isArray(values)) return { formats: [], catalogFormats: [] };
  const formats: Format[] = [];
  const catalogFormats: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    if (FORMATS.has(value)) formats.push(value as Format);
    else if (CATALOG_FORMAT_LABELS.has(value)) catalogFormats.push(value);
  }
  return { formats, catalogFormats };
}

function listedReleaseDate(value: unknown) {
  return typeof value === "string" ? calendarReleaseDate(value) : null;
}

type CollectionField = { name?: string; sort?: boolean };

function quoteFilter(value: string) {
  return `\`${value.replaceAll("`", "")}\``;
}

function fieldNames(fields: CollectionField[]) {
  return new Set(fields.flatMap((field) => (field.name ? [field.name] : [])));
}

function filterClause(format: string | undefined, audience: Audience, options: TitleSearchOptions, fields: Set<string>) {
  const parts: string[] = [];
  const formats = options.formats?.length ? options.formats : format ? [format] : [];
  if (formats.length) parts.push(`formats:=[${formats.map(quoteFilter).join(",")}]`);
  if (options.genres?.length) parts.push(`genres:=[${options.genres.map(quoteFilter).join(",")}]`);
  if (options.ratings?.length) parts.push(`rating:=[${options.ratings.map(quoteFilter).join(",")}]`);
  const year = yearFilter(options.year);
  if (year === "none") parts.push("year:=-1");
  else if (year !== "all") parts.push(`year:>=${year.from} && year:<=${year.to}`);
  if (audience === "coming-soon") {
    if (!fields.has("comingSoon")) {
      throw new CatalogError(
        "incompatible",
        "The titles collection has no comingSoon field. The existing collection was left unchanged, so Coming soon cannot be filtered until that field is indexed.",
      );
    }
    parts.push("comingSoon:=true");
  } else if (audience === "shows") {
    if (!fields.has("kind")) {
      throw new CatalogError(
        "incompatible",
        "The titles collection has no kind field. The existing collection was left unchanged, so Shows cannot be filtered until that field is indexed.",
      );
    }
    parts.push("kind:=show");
    if (fields.has("comingSoon")) parts.push("comingSoon:!=true");
  } else if (audience === "catalog" || audience === "movies") {
    if (fields.has("comingSoon")) parts.push("comingSoon:!=true");
    if (audience === "movies" && fields.has("kind")) parts.push("kind:!=show");
  }
  return parts.join(" && ");
}

function sortClause(orderby: string | undefined, query: string, fields: CollectionField[]) {
  const names = fieldNames(fields);
  const tie = fields.some((field) => field.name === "slug" && field.sort === true) ? ",slug:asc" : "";
  if (!orderby) return query.trim() ? undefined : "year:desc";
  const sort = normalizeSort(orderby);
  if (sort === "name") return `name:asc${tie}`;
  if (sort === "release-year-asc") return `year:asc${tie}`;
  if (sort === "release-date-asc" || sort === "release-date-desc") {
    const direction = sort === "release-date-asc" ? "asc" : "desc";
    const key = names.has("releaseOrdinal") ? "releaseOrdinal" : names.has("releaseDate") ? "releaseDate" : "";
    if (!key) {
      throw new CatalogError(
        "incompatible",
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
  const formats = splitFormats(document?.formats);
  return {
    slug,
    name,
    kind: document?.kind === "show" ? "show" : "movie",
    year: typeof document?.year === "number" ? document.year : 0,
    synopsis: "",
    rating: typeof document?.rating === "string" ? document.rating : "",
    runtime: "",
    genres: Array.isArray(document?.genres) ? document.genres.filter((genre): genre is string => typeof genre === "string") : [],
    formats: formats.formats,
    catalogFormats: formats.catalogFormats,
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

function catalogFailure(err: unknown): CatalogError {
  if (err instanceof CatalogError) return err;
  const status = httpStatus(err);
  if (status === 404) {
    return new CatalogError("not-ready", "The titles collection is missing. The read path did not create it or load sample titles.");
  }
  // Status only. Typesense errors can echo the request, so the raw message stays off this path.
  console.error(`catalog read failed (${status ?? "no-status"})`);
  return new CatalogError("unavailable", "The catalog did not respond. Sample titles were not substituted.");
}

/** Typesense when it is configured. A read never creates or fills the collection. Otherwise the in-memory catalog. */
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
  let info: { num_documents?: number; fields?: CollectionField[] };
  try {
    info = await api.collections(titlesCollection.name).retrieve();
  } catch (err) {
    throw catalogFailure(err);
  }
  if (!info.num_documents) {
    throw new CatalogError("not-ready", "The titles collection has no documents. The read path did not load sample titles.");
  }
  const schemaFields = info.fields ?? [];
  const fields = fieldNames(schemaFields);
  // The new index (src/lib/catalog) has other fields. The first team's pages show their own list until lane B's pages replace them.
  if (fields.has("plain")) return selectTitles(titles, { query, format, audience, limit: size, ...options });
  const q = query.trim();
  const paging = Boolean(options.pageSize && options.pageSize > 0);
  const perPage = paging ? Math.min(250, Math.max(1, Math.floor(options.pageSize ?? size))) : size;
  const page = paging ? Math.max(1, Math.floor(options.page && Number.isFinite(options.page) ? options.page : 1)) : 1;
  const filterBy = filterClause(format, audience, options, fields);
  const sortBy = sortClause(options.orderby, q, schemaFields);
  try {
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
  } catch (err) {
    throw catalogFailure(err);
  }
}
