// How long does a visitor wait after a click? Chromium with a CPU four times slower and "Fast 4G" as in the browser's own tools.
// npm run moves -- http://127.0.0.1:3102 [runs]
import { chromium, type CDPSession, type Page } from "@playwright/test";

const base = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const runs = Number(process.argv[3] ?? 5);
const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9000 * 1024 * 0.9) / 8, uploadThroughput: (1500 * 1024 * 0.9) / 8 };
const HOVER = 150; // A mouse rests about this long on a link before the click. A finger is down for about 80 ms.
const TAP = 80;

type Step = { name: string; act: (page: Page) => Promise<void>; heading: RegExp; poster?: string };
type Result = { heading: number; poster: number; requests: number };

/** In the page: notes the moment of the press, then looks at every frame for the new heading and its first poster. */
function watch({ heading, poster }: { heading: string; poster: string }) {
  const was = `${location.pathname}${location.search}`;
  const seen = window as unknown as { move?: { start: number; heading: number; poster: number } };
  const move = (seen.move = { start: 0, heading: 0, poster: 0 });
  const right = new RegExp(heading);
  // Opening the menu or the search panel is not the click that leads to the page.
  const start = (event: Event) => { if (!(event.target instanceof Element && event.target.closest("[data-stay]"))) move.start ||= performance.now(); };
  addEventListener("go", start, { once: true });
  addEventListener("click", start, { capture: true });
  addEventListener("popstate", start, { capture: true, once: true });
  addEventListener("change", start, { capture: true });
  const look = () => {
    const at = performance.now();
    if (move.start && `${location.pathname}${location.search}` !== was) {
      const title = document.querySelector("main h1");
      const ready = title && right.test(title.textContent ?? "") && !document.querySelector(".cat-results[aria-busy]");
      if (ready && !move.heading) move.heading = at - move.start;
      const image = [...document.querySelectorAll<HTMLImageElement>(poster)].find((one) => { const box = one.getBoundingClientRect(); return box.width > 40 && box.bottom > 0 && box.top < innerHeight; });
      if (ready && !move.poster && (!image || (image.complete && image.naturalWidth > 0))) move.poster = at - move.start;
    }
    if (!move.poster) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

async function press(page: Page, selector: string, phone: boolean) {
  const link = page.locator(selector).first();
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = (await link.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + Math.min(box.height / 2, 60)];
  if (!phone) {
    await page.mouse.move(x, y, { steps: 3 });
    await page.waitForTimeout(HOVER);
    return page.mouse.click(x, y);
  }
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(TAP);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
}

async function search(page: Page) {
  await page.locator(".site-search").click();
  await page.locator(".search input").fill("dune");
  await page.locator("#search-0").waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => addEventListener("keydown", () => dispatchEvent(new Event("go")), { capture: true, once: true }));
  await page.keyboard.press("Enter");
}

const steps = (phone: boolean): Step[] => {
  const nav = (path: string) => async (page: Page) => {
    if (phone) { await page.locator(".site-menu").click(); await page.locator(".site-sheet").waitFor(); await page.waitForTimeout(400); }
    await press(page, phone ? `.site-sheet a[href="${path}"]` : `.site-nav a[href="${path}"]`, phone);
  };
  return [
    { name: "home to Movies", act: nav("/product-type/movies"), heading: /^Movies$/ },
    { name: "Movies to a title", act: (page) => press(page, ".ui-grid .ui-card >> nth=0 >> a", phone), heading: /./, poster: ".title-case img" },
    { name: "Back to Movies", act: (page) => page.evaluate(() => { dispatchEvent(new Event("go")); history.back(); }), heading: /^Movies$/ },
    { name: "the next title", act: (page) => press(page, ".ui-grid .ui-card >> nth=1 >> a", phone), heading: /./, poster: ".title-case img" },
    { name: "title to Shows", act: nav("/product-type/tv-shows"), heading: /^Shows$/ },
    { name: "a sort order", act: async (page) => { await page.locator(".cat-sort select").selectOption("name"); }, heading: /^Shows$/ },
    { name: "a filter", act: (page) => page.evaluate(() => { document.querySelector<HTMLInputElement>('.cat-filters input[name="stock"], input[name="stock"]')!.click(); }), heading: /^Shows$/ },
    { name: "a search", act: search, heading: /./ },
    { name: "results to the queue", act: (page) => press(page, ".site-queue", phone), heading: /./ },
  ];
};

async function oneRun(phone: boolean): Promise<Map<string, Result>> {
  const browser = await chromium.launch();
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  // tsx names functions with a helper that the page doesn't have.
  await context.addInitScript("globalThis.__name = (value) => value");
  const page = await context.newPage();
  const client: CDPSession = await context.newCDPSession(page);
  await client.send("Network.enable");
  await client.send("Network.emulateNetworkConditions", FAST_4G);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let requests = 0;
  page.on("request", (request) => { if (request.url().includes("_rsc=") || request.resourceType() === "document") requests += 1; });
  const results = new Map<string, Result>();
  await page.goto(base, { waitUntil: "networkidle" });
  results.set("(home, page data)", { heading: 0, poster: 0, requests });
  for (const step of steps(phone)) {
    requests = 0;
    await page.evaluate(watch, { heading: step.heading.source, poster: step.poster ?? "main .ui-poster img" });
    await step.act(page);
    await page.waitForFunction(() => (window as unknown as { move: { poster: number } }).move.poster > 0, undefined, { timeout: 15_000 }).catch(async () => { await page.screenshot({ path: "/tmp/moves.png" }); throw new Error(`${phone ? "phone" : "desktop"}: nothing came after "${step.name}" at ${page.url()} (see /tmp/moves.png)`); });
    const move = await page.evaluate(() => (window as unknown as { move: { heading: number; poster: number } }).move);
    await page.waitForLoadState("networkidle");
    results.set(step.name, { ...move, requests });
  }
  await browser.close();
  return results;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const measured = await Promise.all([false, true].map(async (phone) => {
  const all: Map<string, Result>[] = [];
  for (let run = 0; run < runs; run += 1) all.push(await oneRun(phone));
  return { phone, all };
}));
for (const { phone, all } of measured) {
  console.log(`\n${base}, ${phone ? "phone" : "desktop"}, median of ${runs} (ms after the click)`);
  for (const name of all[0]!.keys()) {
    const of = (key: keyof Result) => Math.round(median(all.map((results) => results.get(name)![key])));
    console.log(`  ${name.padEnd(22)} heading ${String(of("heading")).padStart(5)}   first poster ${String(of("poster")).padStart(5)}   page requests ${of("requests")}`);
  }
}
