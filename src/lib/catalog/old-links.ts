// Product addresses of the WordPress shop, such as /product/fallout-season-two-disc-1. Finds our title by rule, and only when it is sure:
// the redirect is permanent, so a browser never asks again. Anything doubtful gets the not-found page with the name in the search field.
import { plainName } from "./text";

export type LinkTitle = { slug: string; name: string; kind: "movie" | "show"; year: number | null; seasonNumber: number | null; discNumber: number | null; listed: boolean };

type Entry = LinkTitle & { names: string[][]; keys: string[] };
/** The titles with their names prepared for comparing, so an unknown address costs little. */
export type LinkIndex = { slugs: Set<string>; entries: Entry[] };

/** Known addresses no rule can be sure about. */
const ALIASES: Record<string, string> = {
  "project-hail-mary-imax-aspect-ratio": "project-hail-mary",
  "it-welcome-to-derry": "it-welcome-to-derry-s1-d1", // the show has one season
};

const CARDINALS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth"];
/** Single letters are left out: Malcolm X is not Malcolm 10. */
const ROMAN: Record<string, number> = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13 };

function toNumber(word: string): number {
  const digits = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(word);
  return digits ? Number(digits[1]) : Math.max(CARDINALS.indexOf(word), ORDINALS.indexOf(word));
}

const NUMBER = `(\\d{1,2}|${CARDINALS.slice(1).join("|")})`;
const ORDINAL = `(\\d{1,2}(?:st|nd|rd|th)|${ORDINALS.slice(1).join("|")})`;
const END = "(?=-|$)";
const SEASONS = [new RegExp(`-(?:the-)?(?:complete-)?${ORDINAL}-(?:season|series)${END}`), new RegExp(`-(?:the-)?(?:complete-)?(?:season|series)-${NUMBER}${END}`), /-s(\d{1,2})(?=-|$)/];
const DISCS = [new RegExp(`-dis[ck]-${NUMBER}${END}`), /-d(\d{1,2})$/];
const EPISODES = /-(?:episodes?|eps?)-(\d{1,3})(?:-(?:to-)?\d{1,3})?(?=-|$)/;
const FORMAT_END = /-(?:4k|uhd|ultra-hd|blu-?ray(?:-3d)?|dvd|steelbook)$/;

type Parts = { name: string; season: number | null; disc: number | null; doubtful: boolean };

function read(slug: string): Parts {
  let rest = slug;
  const take = (patterns: RegExp[]) => {
    const found: number[] = [];
    for (const pattern of patterns) {
      const hit = pattern.exec(rest);
      if (!hit || hit.index === 0) continue;
      found.push(toNumber(hit[1]!));
      rest = rest.slice(0, hit.index) + rest.slice(hit.index + hit[0].length);
    }
    return [...new Set(found)];
  };
  while (FORMAT_END.test(rest)) rest = rest.replace(FORMAT_END, "");
  const discs = take(DISCS);
  const episodes = EPISODES.exec(rest);
  if (episodes) rest = rest.replace(EPISODES, "");
  const seasons = take(SEASONS);
  while (FORMAT_END.test(rest)) rest = rest.replace(FORMAT_END, "");
  // Without a disc number, only the disc that starts with episode 1 is known: the first.
  const doubtful = seasons.length > 1 || discs.length > 1 || (episodes !== null && discs.length === 0 && Number(episodes[1]) !== 1);
  const isShow = seasons.length > 0 || discs.length > 0 || episodes !== null;
  return { name: rest, season: seasons[0] ?? null, disc: isShow ? (discs[0] ?? 1) : null, doubtful };
}

/** One spelling for "part-ii", "part-two" and "part-2", and no "and", which WordPress leaves out for "&". Articles stay: Batman is not The Batman. */
function tokens(slug: string): string[] {
  return slug
    .split("-")
    .filter((word) => word && word !== "and")
    .map((word, index) => (CARDINALS.includes(word) ? String(CARDINALS.indexOf(word)) : index > 0 && ROMAN[word] ? String(ROMAN[word]) : word));
}
const key = (words: string[]) => words.join("");

/** How many letters differ, or more than `most`. */
function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > most) return most + 1;
    row = next;
  }
  return row[b.length]!;
}

/** A slip of the keyboard in a long name. Never another number, a plural or an article: those are other films (Alien, Aliens). */
function misspelled(a: string[], b: string[]): boolean {
  const [one, two] = [key(a), key(b)];
  const length = Math.min(one.length, two.length);
  const most = length < 20 ? 1 : 2;
  if (length < 12 || distance(one, two, most) > most) return false;
  const digits = (words: string[]) => words.join(" ").match(/\d+/g)?.join() ?? "";
  const bare = (words: string[]) => key(words.filter((word) => !["a", "an", "the"].includes(word)).map((word) => word.replace(/s$/, "")));
  return digits(a) === digits(b) && bare(a) !== bare(b);
}

export function linkIndex(titles: LinkTitle[]): LinkIndex {
  const entries = titles.filter((title) => title.listed).map((title) => {
    const names = [tokens(plainName(title.name).replaceAll(" ", "-")), tokens(title.slug)];
    return { ...title, names, keys: names.map(key) };
  });
  return { slugs: new Set(titles.map((title) => title.slug)), entries };
}

/** Our slug for an address of the old shop, or null when we don't have the title or cannot be sure. */
export function findOldLink(slug: string, { slugs, entries }: LinkIndex): string | null {
  const wanted = slug.toLowerCase();
  if (wanted.length > 150 || slugs.has(wanted)) return null;
  const alias = ALIASES[wanted];
  if (alias) return entries.some((title) => title.slug === alias) ? alias : null;

  const { name, season, disc, doubtful } = read(wanted);
  if (doubtful || !name) return null;
  const pool = entries.filter((title) => (title.kind === "show") === (disc !== null) && (season === null || title.seasonNumber === season));
  const search = (words: string[], year: number | null) => {
    const near = pool.filter((title) => year === null || (title.year !== null && Math.abs(title.year - year) <= 1));
    const same = near.filter((title) => title.keys.includes(key(words)));
    return same.length ? same : near.filter((title) => misspelled(title.names[0]!, words));
  };
  let found = search(tokens(name), null);
  const year = /^(.+)-((?:19|20)\d\d)$/.exec(name);
  if (found.length === 0 && year) found = search(tokens(year[1]!), Number(year[2]));
  if (disc !== null) {
    // Without a season in the address there must be only one it can be.
    if (new Set(found.map((title) => `${title.name} ${title.seasonNumber}`)).size !== 1) return null;
    found = found.filter((title) => (title.discNumber ?? 1) === disc);
  }
  return found.length === 1 ? found[0]!.slug : null;
}

/** The name in an old address, for the search field: "cobra-kai-s6-d3-4k" gives "cobra kai". */
export function wordsOfLink(slug: string): string {
  const { name } = read(slug.toLowerCase());
  return name.replace(/(.)-(?:19|20)\d\d$/, "$1").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100);
}
