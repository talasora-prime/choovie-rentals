// What a visitor chose in the catalog, as plain values. Used on the server and in the browser.
import { SORTS, type CatalogFacets, type CatalogQuery, type CatalogSort, type FacetValue } from "@/lib/catalog/types";
import { FORMAT_SLUG, catalogSearch } from "@/lib/catalog/url";

export type View = "grid" | "list";
export type Group = keyof CatalogFacets;

/** The groups in the filter column. `param` is the name in the address bar. */
export const GROUPS: { key: Group; param: string; title: string; find?: string }[] = [
  { key: "formats", param: "format", title: "Format" },
  { key: "genres", param: "genre", title: "Genre", find: "Find a genre" },
  { key: "decades", param: "decade", title: "Decade" },
  { key: "features", param: "sound", title: "Sound and picture" },
  { key: "ratings", param: "rating", title: "Rating" },
  { key: "labels", param: "label", title: "Label", find: "Find a label" },
];

export const SORT_LABEL: Record<CatalogSort, string> = {
  newest: "Newest arrivals",
  oldest: "Oldest arrivals",
  name: "Name, A to Z",
  "year-new": "Year, newest first",
  "year-old": "Year, oldest first",
  release: "Release date",
};
export const sortsFor = (section: CatalogQuery["section"]) => SORTS.filter((sort) => sort !== "release" || section === "coming-soon");

export const hrefOf = (path: string, query: CatalogQuery, view: View) => `${path}${catalogSearch(query, view)}`;

const chosen = (query: CatalogQuery, group: Group) => (query[group] as (string | number)[]).map(String);
export const isChosen = (query: CatalogQuery, group: Group, value: string) => chosen(query, group).includes(value);

/** Turns one value on or off. Any change goes back to the first page. */
export function toggle(query: CatalogQuery, group: Group, value: string): CatalogQuery {
  const now = query[group] as (string | number)[];
  const next = isChosen(query, group, value) ? now.filter((item) => String(item) !== value) : [...now, group === "decades" ? Number(value) : value];
  return { ...query, [group]: next, page: 1 };
}

export function clearAll(query: CatalogQuery): CatalogQuery {
  return { ...query, q: "", formats: [], features: [], genres: [], ratings: [], labels: [], decades: [], availableOnly: false, page: 1 };
}

/** The value as it stands in the address bar. */
export const paramValue = (group: Group, value: string) => (group === "formats" ? FORMAT_SLUG[value as keyof typeof FORMAT_SLUG] : value);

const FORMAT_NAME: Record<string, string> = { "Blu-Ray": "Blu-ray", "Blu-Ray + Blu-Ray 3D": "Blu-ray 3D" };
const nameOf = (group: Group, value: string) => (group === "decades" ? `${value}s` : FORMAT_NAME[value] ?? value);

/** The values of a group, with chosen ones that match nothing right now still in the list. */
export function valuesOf(facets: CatalogFacets, query: CatalogQuery, group: Group): FacetValue[] {
  const missing = chosen(query, group).filter((value) => !facets[group].some((item) => item.value === value));
  return [...facets[group], ...missing.map((value) => ({ value, label: nameOf(group, value), count: 0 }))];
}

export type Chip = { key: string; label: string; without: CatalogQuery };

/** Every active filter, with the state that is left when it is taken away. */
export function chipsOf(query: CatalogQuery): Chip[] {
  const chips = GROUPS.flatMap(({ key }) => chosen(query, key).map((value) => ({ key: `${key}:${value}`, label: nameOf(key, value), without: toggle(query, key, value) })));
  if (query.availableOnly) chips.push({ key: "stock", label: "In stock", without: { ...query, availableOnly: false, page: 1 } });
  if (query.q) chips.unshift({ key: "s", label: `“${query.q}”`, without: { ...query, q: "", page: 1 } });
  return chips;
}
