// Every public page works in every browser. Tests look for roles and visible words, never for class names.
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./helpers";

// Pages the first team built, with faults these tests found. The lane that replaces a page removes its line here.
const WAITING: Record<string, string> = {
  "/product-type/tv-shows": "lane B: a card heading skips a level",
  "/product-type/coming-soon": "lane B: aria-pressed on links",
  "/my-account": "lane C: no h1 on a phone, and the small button in the password field is under 24 px",
  "/movie-que": "lane C: a signed-out visitor lands on the login page above",
  "/faq": "lane E: two landmarks of the same kind without a name",
  "/cart": "lane C: a signed-out visitor lands on the login page above",
  "title page": "lane B: asks for the queue while signed out, which logs a 401",
  "missing page": "lane E: no way back in the page itself",
};

const PAGES = [
  ["/", /choovie|rentals by mail/i], ["/product-type/movies", /movies/i], ["/product-type/tv-shows", /shows/i], ["/product-type/coming-soon", /coming soon/i],
  ["/subscribe", /plan|subscri/i], ["/20off", /20%/], ["/faq", /faq|questions/i], ["/movie-que", /queue|account|log in/i], ["/cart", /cart|account|log in/i],
  ["/my-account", /account|log in|sign in/i], ["/privacy-policy", /privacy/i], ["/terms-and-conditions", /terms/i],
] as const;

for (const [path, title] of PAGES) {
  test(`${path} works`, async ({ page }) => {
    test.fixme(path in WAITING, WAITING[path]);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeAttached();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
  });
}

test("a visitor finds a film and opens it", async ({ page }) => {
  test.fixme("title page" in WAITING, WAITING["title page"]);
  await page.goto("/product-type/movies");
  const film = page.getByRole("main").locator('a[href^="/product/"]').first();
  const address = await film.getAttribute("href");
  await film.click();
  await page.waitForURL(`**${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/\S/);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

test("posters load", async ({ page }) => {
  await page.goto("/product-type/movies");
  const poster = page.getByRole("main").getByRole("img").first();
  await poster.scrollIntoViewIfNeeded();
  await expect.poll(() => poster.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : 1))).toBeGreaterThan(0);
});

test.describe("missing pages", () => {
  test.use({ allowErrors: [/404/] });
  test("say so with status 404 and a way back", async ({ page }) => {
    test.fixme("missing page" in WAITING, WAITING["missing page"]);
    for (const path of ["/no-such-page", "/product/no-such-title"]) {
      expect((await page.goto(path))?.status(), path).toBe(404);
      await expect(page.getByRole("main").getByRole("link").first()).toBeVisible();
    }
  });
});
