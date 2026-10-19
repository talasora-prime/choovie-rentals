import Typesense from "typesense";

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
