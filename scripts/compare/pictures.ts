// Pictures at 390 and 1440 px plus an axe check, all from ONE load per page. Pages run side by side, or one by one with --gentle.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { GENTLE_PAUSE_MS, PAGES, SIZES, WIDTHS, isBroken, pageUrl, saveSite, wait, type AxeResult, type Options, type Width } from "./common";

const SCREENS = 2; // how many screens of the page a picture shows

async function axe(page: Page): Promise<AxeResult & { version: string }> {
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return {
    version: found.testEngine.version,
    rules: found.violations.length,
    elements: found.violations.reduce((sum, v) => sum + v.nodes.length, 0),
    serious: found.violations.filter((v) => v.impact === "serious" || v.impact === "critical").length,
    ids: found.violations.map((v) => v.id).sort(),
  };
}

/** Scroll down and back, so that lazy pictures load as they do for a visitor. */
async function settle(page: Page, height: number) {
  for (let y = 0; y < height * SCREENS; y += height / 2) {
    await page.mouse.wheel(0, height / 2);
    await wait(250);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
  // A slow gallery must not look like a missing poster: wait until every picture in view is loaded and no longer fading in.
  const ready = (limit: number) => [...document.images].every((img) => {
    const box = img.getBoundingClientRect();
    if (box.width < 40 || box.height < 40 || box.top > limit || box.bottom < 0) return true;
    if (!img.complete || !img.naturalWidth) return false;
    for (let el: Element | null = img; el; el = el.parentElement) if (Number(getComputedStyle(el).opacity) < 0.05) return false;
    return true;
  });
  await page.waitForFunction(ready, height * SCREENS, { timeout: 8_000 }).catch(() => console.warn(`Look at the picture of ${page.url()}: not every image was visible`));
  await wait(600);
}

/** Visible words, links and buttons, to write the parity list from. Keep these files out of Git. */
async function notes(page: Page, file: string) {
  const text = await page.evaluate(() => {
    const controls = [...document.querySelectorAll("a, button, input, select, textarea, summary")].map((el) => {
      const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.getAttribute("name") || "").replace(/\s+/g, " ").trim();
      return `${el.tagName.toLowerCase()} ${el.getAttribute("type") ?? ""} "${label.slice(0, 90)}" ${el.getAttribute("href") ?? ""}`;
    });
    return `${document.title}\n\n${document.body.innerText}\n\n== controls ==\n${[...new Set(controls)].join("\n")}`;
  });
  writeFileSync(file, text);
}

async function onePage(browser: Browser, o: Options, name: string, url: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: SIZES[1440] }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    const broken: string[] = [];
    page.on("response", (r) => { if (isBroken(url, r.url(), r.request().resourceType(), r.status())) broken.push(`${r.url()} answered ${r.status()}`); });
    const response = await page.goto(url, { waitUntil: "load", timeout: 45_000 });
    const status = response?.status() ?? 0;
    if (status >= 400) throw new Error(`${url} answered ${status}`);
    if (broken.length) throw new Error(`${url} is broken: ${broken[0]}`);
    const checks = {} as Record<Width, AxeResult>;
    let version = "";
    for (const width of [...WIDTHS].reverse()) {
      const height = SIZES[width];
      await page.setViewportSize({ width, height });
      await page.mouse.move(width / 2, height / 2);
      await settle(page, height);
      if (width === 1440 && o.notes) await notes(page, join(o.notes, `${name}.txt`));
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      const png = await page.screenshot({ fullPage: true, animations: "disabled", clip: { x: 0, y: 0, width, height: Math.min(full, height * SCREENS) } });
      await sharp(png).webp({ quality: 80 }).toFile(join(o.out, "shots", o.name, `${name}-${width}.webp`));
      ({ version, ...checks[width] } = await axe(page));
    }
    return { name, version, result: { url: page.url(), status, axe: checks } };
  } finally {
    await context.close();
  }
}

export async function takePictures(o: Options) {
  mkdirSync(join(o.out, "shots", o.name), { recursive: true });
  if (o.notes) mkdirSync(o.notes, { recursive: true });
  const browser = await chromium.launch();
  try {
    const done: Awaited<ReturnType<typeof onePage>>[] = [];
    if (o.gentle) {
      for (const p of PAGES) {
        if (done.length) await wait(GENTLE_PAUSE_MS);
        done.push(await onePage(browser, o, p.name, await pageUrl(o, p.path)));
        console.log(`picture ${p.name}`);
      }
    } else {
      done.push(...(await Promise.all(PAGES.map(async (p) => onePage(browser, o, p.name, await pageUrl(o, p.path))))));
    }
    saveSite(o, {
      pictures: {
        date: new Date().toISOString(), chrome: browser.version(), axe: done[0]?.version ?? "",
        pages: Object.fromEntries(done.map((d) => [d.name, d.result])),
      },
    });
  } finally {
    await browser.close();
  }
}
