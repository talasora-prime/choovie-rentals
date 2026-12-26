// What the comparison scripts share: the pages, the options and the results file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg, totalmem } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

export const SITES = { original: "Original", first: "First team", new: "New" } as const;
export type SiteName = keyof typeof SITES;
export const SITE_NAMES = Object.keys(SITES) as SiteName[];

export const SIZES = { 390: 844, 1440: 900 } as const;
export type Width = keyof typeof SIZES;
export const WIDTHS = [390, 1440] as const;

export const FORMS = ["mobile", "desktop"] as const;
export type Form = (typeof FORMS)[number];

export const PAGES = [
  { name: "home", path: "/", speed: true },
  { name: "movies", path: "/product-type/movies/", speed: true },
  { name: "title", path: "/product/{title}/", speed: true },
  { name: "subscribe", path: "/subscribe/", speed: false },
  { name: "faq", path: "/faq/", speed: false },
  { name: "login", path: "/my-account/", speed: false },
];

export type Run = {
  performance: number; accessibility: number; bestPractices: number;
  lcpMs: number; cls: number; tbtMs: number; serverMs: number;
  bytes: number; jsBytes: number; imageBytes: number; requests: number;
  benchmarkIndex: number;
};
export type Measured = { url: string; median: Run; runs: Run[] };
export type AxeResult = { rules: number; elements: number; serious: number; ids: string[] };
export type Machine = { cpu: string; cores: number; memoryGb: number; loadAtStart: number; loadAtEnd: number };
export type Site = {
  base: string; note?: string;
  speed?: { date: string; lighthouse: string; chrome: string; runs: number; machine: Machine; pages: Record<string, Record<Form, Measured>> };
  pictures?: { date: string; chrome: string; axe: string; pages: Record<string, { url: string; status: number; axe: Record<Width, AxeResult> }> };
};
export type Results = { method: string[]; sites: Partial<Record<SiteName, Site>> };

export function options() {
  const { values } = parseArgs({
    options: {
      base: { type: "string" },
      name: { type: "string", default: "new" },
      title: { type: "string", default: "made" },
      only: { type: "string" },
      runs: { type: "string", default: "3" },
      gentle: { type: "boolean", default: false },
      note: { type: "string" },
      notes: { type: "string" },
      out: { type: "string", default: "docs/evidence/compare" },
    },
  });
  if (!(values.name in SITES)) throw new Error(`--name is one of: ${SITE_NAMES.join(", ")}`);
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs is a whole number, 1 or more");
  return { ...values, name: values.name as SiteName, runs: values.gentle ? 1 : runs, base: values.base && new URL(values.base).origin };
}
export type Options = ReturnType<typeof options> & { base: string };

/**
 * The address the site itself links to. Our sites drop the last slash with a redirect that a visitor who follows links never sees,
 * so it is not part of the measurement. With --gentle there is no extra request: the original uses these addresses as they are.
 */
export async function pageUrl(o: Options, path: string) {
  const url = new URL(path.replace("{title}", o.title), o.base).href;
  if (o.gentle) return url;
  const answer = await fetch(url);
  await answer.arrayBuffer();
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  return answer.url;
}
/** A style, script or font of the site itself that did not arrive. */
export const isBroken = (page: string, file: string, type = "", status = 0) =>
  status >= 400 && /^(stylesheet|script|font)$/i.test(type) && new URL(file).origin === new URL(page).origin;
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Between two page loads on a site that is not ours. */
export const GENTLE_PAUSE_MS = 8_000;

export const machine = () => ({ cpu: cpus()[0]?.model.trim() ?? "?", cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) });
export const load = () => Math.round((loadavg()[0] ?? 0) * 10) / 10;

export function readResults(out: string): Results {
  const file = join(out, "baseline.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { method: [], sites: {} };
}

export function saveSite(o: Options, part: Partial<Site>) {
  const results = readResults(o.out);
  const old = results.sites[o.name];
  // Numbers of another address must not stay next to the new ones.
  const keep = old?.base === o.base ? old : undefined;
  results.sites[o.name] = { ...keep, base: o.base, ...(o.note ? { note: o.note } : {}), ...part };
  writeFileSync(join(o.out, "baseline.json"), `${JSON.stringify(results, null, 2)}\n`);
}
