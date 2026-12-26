// Writes the tables of baseline.md from baseline.json. Text outside the two marks is written by hand and stays.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FORMS, PAGES, SITES, SITE_NAMES, WIDTHS, readResults, type Form, type Results, type Run, type SiteName } from "./common";

const START = "<!-- numbers: written by npm run compare -->";
const END = "<!-- /numbers -->";

const kb = (n: number) => `${Math.round(n / 1000).toLocaleString("en-US")} KB`;
const seconds = (n: number) => `${(n / 1000).toFixed(2)} s`;
const plain = (n: number) => String(n);
type Row = { key: keyof Run; label: string; show: (n: number) => string; higher?: true; budget?: string };
const ROWS: Row[] = [
  { key: "performance", label: "Performance", show: plain, higher: true, budget: ">= 95" },
  { key: "accessibility", label: "Accessibility", show: plain, higher: true, budget: "100" },
  { key: "bestPractices", label: "Best practices", show: plain, higher: true, budget: "100" },
  { key: "lcpMs", label: "LCP", show: seconds, budget: "< 1.8 s" },
  { key: "cls", label: "CLS", show: plain, budget: "< 0.02" },
  { key: "tbtMs", label: "TBT", show: (n) => `${n} ms` },
  { key: "bytes", label: "All bytes", show: kb },
  { key: "jsBytes", label: "JavaScript", show: kb, budget: "< 130 KB" },
  { key: "imageBytes", label: "Pictures", show: kb },
  { key: "requests", label: "Requests", show: plain },
  { key: "serverMs", label: "Server answer", show: (n) => `${n} ms` },
];

const speed = (r: Results, site: SiteName, page: string, form: Form) => r.sites[site]?.speed?.pages[page]?.[form]?.median;
const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");

function speedTable(r: Results, form: Form) {
  const rows = PAGES.filter((p) => p.speed).flatMap((p) => ROWS.map((row) => [
    `${p.name}: ${row.label}`,
    ...SITE_NAMES.map((site) => { const run = speed(r, site, p.name, form); return run ? row.show(run[row.key]) : "-"; }),
    ...(form === "mobile" ? [row.budget ?? ""] : []),
  ]));
  return `### ${form === "mobile" ? "Phone" : "Desktop"}\n\n${table(["Page and number", ...SITE_NAMES.map((s) => SITES[s]), ...(form === "mobile" ? ["Budget"] : [])], rows)}`;
}

/** Everything where the original has the better number. Small differences too: the reader decides what matters. */
function originalWins(r: Results, against: SiteName) {
  if (!r.sites[against]?.speed || !r.sites.original?.speed) return "- Not measured yet.";
  const wins = FORMS.flatMap((form) => PAGES.filter((p) => p.speed).flatMap((p) => ROWS.flatMap((row) => {
    const a = speed(r, "original", p.name, form)?.[row.key];
    const b = speed(r, against, p.name, form)?.[row.key];
    if (a === undefined || b === undefined || !(row.higher ? a > b : a < b)) return [];
    return [`- ${p.name}, ${form === "mobile" ? "phone" : "desktop"}: ${row.label} ${row.show(a)}, against ${row.show(b)}`];
  })));
  return wins.length ? wins.join("\n") : "- In none of the measured numbers.";
}

function axeTable(r: Results) {
  const rows = PAGES.flatMap((p) => WIDTHS.map((w) => [`${p.name}, ${w} px`, ...SITE_NAMES.map((s) => {
    const a = r.sites[s]?.pictures?.pages[p.name]?.axe[w];
    return a ? (a.rules ? `${a.rules} (${a.elements} elements)` : "none") : "-";
  })]));
  return table(["Page", ...SITE_NAMES.map((s) => SITES[s])], rows);
}

function sources(r: Results) {
  return table(["Site", "Address", "Measured (UTC)", "Runs", "Lighthouse, Chrome", "Load of the machine", "What it is"], SITE_NAMES.flatMap((s) => {
    const site = r.sites[s];
    if (!site) return [];
    const m = site.speed;
    return [[SITES[s], site.base, m?.date.slice(0, 16).replace("T", " ") ?? "-", String(m?.runs ?? "-"), m ? `${m.lighthouse}, ${m.chrome}` : "-", m ? `${m.machine.loadAtStart} to ${m.machine.loadAtEnd} on ${m.machine.cores} cores` : "-", site.note ?? ""]];
  }));
}

export function writeReport(out: string) {
  const r = readResults(out);
  const numbers = [
    START, "## What was measured", sources(r), "## Speed", ...FORMS.map((f) => speedTable(r, f)),
    "## Accessibility rules broken, found by axe (WCAG 2.2 A and AA)", axeTable(r),
    "## Where the original has the better number than the new site", originalWins(r, "new"),
    "## Where the original has the better number than the first team", originalWins(r, "first"), END,
  ].join("\n\n");
  const file = join(out, "baseline.md");
  const old = existsSync(file) ? readFileSync(file, "utf8") : `# Comparison\n\n${START}${END}\n`;
  const [from, to] = [old.indexOf(START), old.indexOf(END)];
  if (from < 0 || to < from) throw new Error(`${file} lost its marks ${START} ${END}`);
  writeFileSync(file, old.slice(0, from) + numbers + old.slice(to + END.length));
}
