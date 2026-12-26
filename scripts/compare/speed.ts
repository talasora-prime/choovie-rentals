// Lighthouse, one page at a time so that no measurement disturbs another. Every number is the median of the runs.
import { chromium } from "@playwright/test";
import type { Result } from "lighthouse";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { FORMS, GENTLE_PAUSE_MS, PAGES, isBroken, load, machine, pageUrl, saveSite, wait, type Form, type Measured, type Options, type Run } from "./common";

type Request = { resourceType?: string; transferSize?: number; statusCode?: number; url: string };

function numbers(lhr: Result): Run {
  const audit = (id: string) => {
    const value = lhr.audits[id]?.numericValue;
    if (value === undefined) throw new Error(`Lighthouse gave no ${id}: ${lhr.audits[id]?.errorMessage ?? "?"}`);
    return value;
  };
  const score = (id: string) => Math.round((lhr.categories[id]?.score ?? NaN) * 100);
  const details = lhr.audits["network-requests"]?.details as { items?: Request[] } | undefined;
  const requests = (details?.items ?? []).filter((r) => r.url.startsWith("http"));
  const bytes = (type?: string) => requests.filter((r) => !type || r.resourceType === type).reduce((sum, r) => sum + (r.transferSize ?? 0), 0);
  return {
    performance: score("performance"), accessibility: score("accessibility"), bestPractices: score("best-practices"),
    lcpMs: Math.round(audit("largest-contentful-paint")), cls: Math.round(audit("cumulative-layout-shift") * 1000) / 1000,
    tbtMs: Math.round(audit("total-blocking-time")), serverMs: Math.round(audit("server-response-time")),
    bytes: bytes(), jsBytes: bytes("Script"), imageBytes: bytes("Image"), requests: requests.length,
    benchmarkIndex: Math.round(lhr.environment.benchmarkIndex),
  };
}

export function median(runs: Run[]): Run {
  const middle = (key: keyof Run) => {
    const sorted = runs.map((r) => r[key]).sort((a, b) => a - b);
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
  };
  return Object.fromEntries((Object.keys(runs[0]!) as (keyof Run)[]).map((key) => [key, middle(key)])) as Run;
}

/** Lighthouse as its own process: inside tsx its functions break when they are sent to the browser. A fresh Chrome each time. */
async function measure(url: string, form: Form): Promise<Result> {
  const cli = join(process.cwd(), "node_modules/lighthouse/cli/index.js");
  const args = [cli, url, "--quiet", "--output=json", "--only-categories=performance,accessibility,best-practices", "--disable-full-page-screenshot", "--chrome-flags=--headless=new"];
  if (form === "desktop") args.push("--preset=desktop");
  const env = { ...process.env, CHROME_PATH: chromium.executablePath() };
  const { stdout } = await promisify(execFile)(process.execPath, args, { env, maxBuffer: 2 ** 27, timeout: 120_000 });
  const lhr = JSON.parse(stdout) as Result;
  if (lhr.runtimeError) throw new Error(`${url}: ${lhr.runtimeError.message}`);
  // A page without its styles and scripts is very fast. That must never count as a good result.
  const details = lhr.audits["network-requests"]?.details as { items?: Request[] } | undefined;
  const broken = details?.items?.find((r) => isBroken(url, r.url, r.resourceType, r.statusCode));
  if (broken) throw new Error(`${url} is broken: ${broken.url} answered ${broken.statusCode}`);
  return lhr;
}

export async function measureSpeed(o: Options) {
  const loadAtStart = load();
  const pages: Record<string, Record<Form, Measured>> = {};
  let last: Result | undefined;
  for (const p of PAGES.filter((page) => page.speed)) {
    const url = await pageUrl(o, p.path);
    const forms = {} as Record<Form, Measured>;
    for (const form of FORMS) {
      const runs: Run[] = [];
      for (let i = 0; i < o.runs; i++) {
        if (o.gentle && last) await wait(GENTLE_PAUSE_MS);
        last = await measure(url, form);
        runs.push(numbers(last));
      }
      forms[form] = { url: last!.finalDisplayedUrl, median: median(runs), runs };
      console.log(`speed ${p.name} ${form}: ${runs.map((r) => r.performance).join(" ")}`);
    }
    pages[p.name] = forms;
  }
  saveSite(o, {
    speed: {
      date: new Date().toISOString(), lighthouse: last!.lighthouseVersion, chrome: /Chrome\/([\d.]+)/.exec(last!.environment.hostUserAgent)?.[1] ?? "?",
      runs: o.runs, machine: { ...machine(), loadAtStart, loadAtEnd: load() }, pages,
    },
  });
}
