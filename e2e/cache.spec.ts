// Fast pages must not mix people up: what one member sees never reaches another, and Back shows the page as it was.
import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./helpers";

const PAGES = ["/", "/product-type/movies", "/product-type/tv-shows", "/product/dune", "/search?s=dune", "/subscribe", "/faq"];
const PRIVATE = ["/movie-que", "/cart", "/my-account"];
const RSC = { RSC: "1" };

test.describe("what may be kept", () => {
  test("a browser may keep public pages for Back, no shared cache may keep any page", async ({ request }) => {
    for (const path of [...PAGES, ...PRIVATE]) {
      const control = (await request.get(path)).headers()["cache-control"]!;
      expect(control, path).toContain("private");
      expect(control, path).not.toMatch(/public|s-maxage/);
      expect(control.includes("no-store"), `${path}: ${control}`).toBe(PRIVATE.includes(path));
    }
  });
});

test.describe("members and visitors", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "makes accounts, so not on a server that is in use");

  async function join(page: Page, name: string) {
    await page.goto("/my-account/register");
    const main = page.getByRole("main");
    await main.getByLabel("Your name (optional)", { exact: true }).fill(name);
    await main.getByLabel("Email", { exact: true }).fill(`e2e-${randomUUID()}@example.com`);
    await main.getByLabel("Password", { exact: true }).fill("shelf-and-box-7");
    await main.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByRole("banner").getByText(name)).toBeAttached(); // On a phone the header has no room for it.
  }

  /** The page as HTML and as the data a click fetches. */
  const both = async (request: APIRequestContext, path: string) => {
    const url = `${path}${path.includes("?") ? "&" : "?"}_rsc=x`;
    const [html, data] = await Promise.all([request.get(path), request.get(url, { headers: RSC })]);
    return (await html.text()) + (await data.text());
  };

  test("nobody gets the name or the queue of somebody else, in any order", async ({ browser, baseURL }) => {
    const open = async () => browser.newContext({ baseURL });
    const [a, b, visitor] = await Promise.all([open(), open(), open()]);
    const [ada, bea] = [`Ada${randomUUID().slice(0, 8)}`, `Bea${randomUUID().slice(0, 8)}`];
    await Promise.all([join(await a.newPage(), ada), join(await b.newPage(), bea)]);
    for (const path of [...PAGES, ...PRIVATE]) {
      const expectOwn = (text: string, own: string | null) => { for (const name of [ada, bea]) expect(text.includes(name), `${name} on ${path}`).toBe(name === own); };
      expectOwn(await both(a.request, path), ada);
      expectOwn(await both(visitor.request, path), null);
      expectOwn(await both(b.request, path), bea);
      const [one, two, three] = await Promise.all([both(visitor.request, path), both(b.request, path), both(a.request, path)]);
      expectOwn(one, null);
      expectOwn(two, bea);
      expectOwn(three, ada);
      expect((await a.request.get(path)).headers()["cache-control"], `${path} for a member`).toContain("no-store");
    }
    await Promise.all([a.close(), b.close(), visitor.close()]);
  });
});

test("Back stands where it was, also far down a list", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => { const link = document.querySelector<HTMLAnchorElement>('main a[href="/product-type/movies"], footer a[href="/product-type/movies"]')!; link.click(); });
  await expect(page.getByRole("heading", { level: 1, name: "Movies" })).toBeVisible();
  const card = page.locator(".ui-card").nth(30);
  await card.scrollIntoViewIfNeeded();
  const name = await card.getByRole("link").innerText();
  await page.evaluate(() => addEventListener("click", () => { document.body.dataset.at = String(scrollY); }, { capture: true, once: true }));
  await card.getByRole("link").click();
  const before = Number(await page.evaluate(() => document.body.dataset.at));
  expect(before).toBeGreaterThan(300);
  await expect(page.locator(".title-case")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(card.getByRole("link")).toHaveText(name);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});

/** Counts what is animated from now on. */
const countMotion = (page: Page) => page.addInitScript(() => {
  const animate = Element.prototype.animate;
  const seen = ((window as unknown as { moved: string[] }).moved = [] as string[]);
  Element.prototype.animate = function (...args) { seen.push(`${this.id || this.className} ${(args[1] as KeyframeAnimationOptions).duration}`); return animate.apply(this, args); };
});
const moved = (page: Page) => page.evaluate(() => (window as unknown as { moved: string[] }).moved);

async function openFirstTitle(page: Page) {
  await page.goto("/product-type/movies");
  await page.locator(".ui-card img").first().evaluate((image: HTMLImageElement) => image.decode());
  await page.locator(".ui-card a").first().click();
  await expect(page.locator(".title-case")).toBeVisible();
}

test("with less motion nothing moves", async ({ page }) => {
  await countMotion(page);
  await openFirstTitle(page);
  expect(await moved(page)).toEqual([]);
});

test.describe("motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("the content fades in and the poster goes to its case, once and briefly; Back does not move", async ({ page }) => {
    await countMotion(page);
    await openFirstTitle(page);
    expect(await moved(page)).toEqual(["main 150", "site-travel 200"]);
    await expect(page.locator(".site-travel")).toHaveCount(0);
    await expect(page.locator(".title-case img")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Movies" })).toBeVisible();
    expect(await moved(page)).toHaveLength(2);
  });
});
