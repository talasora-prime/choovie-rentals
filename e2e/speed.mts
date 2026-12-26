// npm run speed -- <address> [more addresses]      phone Lighthouse, median of 3, against the budgets in docs/DESIGN.md
// About 40 seconds per address. Runs one at a time, because two at once would slow each other down.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const LIGHTHOUSE = "lighthouse@13.9.1"; // started with npx, so normal installs stay small
const RUNS = Number(process.env.RUNS ?? 3);
const run = promisify(execFile);

type Row = { label: string; budget: string; ok: (value: number) => boolean; show: (value: number) => string };
const score = (label: string, least: number): Row => ({ label, budget: `>= ${least}`, ok: (v) => v >= least, show: (v) => String(Math.round(v)) });
const ROWS: Record<string, Row> = {
  performance: score("Performance", 95),
  accessibility: score("Accessibility", 100),
  "best-practices": score("Best practices", 100),
  lcp: { label: "LCP", budget: "< 1.80 s", ok: (v) => v < 1800, show: (v) => `${(v / 1000).toFixed(2)} s` },
  cls: { label: "CLS", budget: "< 0.02", ok: (v) => v < 0.02, show: (v) => v.toFixed(3) },
  // Lighthouse cannot measure INP (budget 150 ms) without a person. Blocked time is the lab value that predicts it.
  tbt: { label: "Blocked time (for INP)", budget: "< 150 ms", ok: (v) => v < 150, show: (v) => `${Math.round(v)} ms` },
  // React and Next alone are 131 KB (16.5.3), so this leaves 20 KB for our own code.
  js: { label: "First-load JS, gzip", budget: "< 151 KB", ok: (v) => v < 151, show: (v) => `${v.toFixed(1)} KB` },
};
type Report = { categories: Record<string, { score: number | null }>; audits: Record<string, { numericValue?: number }>; runtimeError?: { message: string } };

async function lighthouse(url: string, folder: string, index: number): Promise<Record<string, number>> {
  const file = path.join(folder, `${index}.json`);
  await run("npx", ["--yes", LIGHTHOUSE, url, "--quiet", "--output=json", `--output-path=${file}`, "--only-categories=performance,accessibility,best-practices",
    "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage"], { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 64e6 });
  const report = JSON.parse(await readFile(file, "utf8")) as Report;
  if (report.runtimeError) throw new Error(report.runtimeError.message);
  const points = Object.fromEntries(["performance", "accessibility", "best-practices"].map((key) => [key, (report.categories[key]!.score ?? 0) * 100]));
  const value = (audit: string) => report.audits[audit]?.numericValue ?? Number.NaN;
  return { ...points, lcp: value("largest-contentful-paint"), cls: value("cumulative-layout-shift"), tbt: value("total-blocking-time") };
}

/** Scripts named in the HTML, as gzip, whatever the server or Cloudflare uses. Old-browser files (nomodule) are never loaded. */
async function firstLoadJs(url: string): Promise<number> {
  const html = await (await fetch(url)).text();
  const tags = html.match(/<script\b[^>]*\bsrc="[^"]+"[^>]*>/g) ?? [];
  const files = new Set(tags.filter((tag) => !/\snomodule/i.test(tag)).map((tag) => new URL(/\bsrc="([^"]+)"/.exec(tag)![1]!.replaceAll("&amp;", "&"), url).href));
  const sizes = await Promise.all([...files].map(async (file) => gzipSync(Buffer.from(await (await fetch(file)).arrayBuffer())).length));
  return sizes.reduce((sum, size) => sum + size, 0) / 1024;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

const urls = process.argv.slice(2);
if (urls.length === 0) { console.error("usage: npm run speed -- <address> [more addresses]"); process.exit(2); }
const folder = await mkdtemp(path.join(tmpdir(), "choovie-speed-"));
let missed = 0;
try {
  for (const url of urls) {
    const js = await firstLoadJs(url);
    const runs: Record<string, number>[] = [];
    for (let index = 0; index < RUNS; index += 1) runs.push(await lighthouse(url, folder, index));
    console.log(`\n${url}  (phone, median of ${RUNS})`);
    for (const [key, row] of Object.entries(ROWS)) {
      const value = key === "js" ? js : median(runs.map((result) => result[key]!));
      const ok = row.ok(value);
      if (!ok) missed += 1;
      console.log(`  ${row.label.padEnd(24)}${row.show(value).padStart(10)}   ${row.budget.padEnd(10)} ${ok ? "ok" : "MISSED"}`);
    }
  }
} finally {
  await rm(folder, { recursive: true });
}
console.log(missed ? `\n${missed} budgets missed.` : "\nAll budgets met.");
process.exit(missed ? 1 : 0);
