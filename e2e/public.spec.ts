// The shop window: home, catalog, search and title pages, by mouse, by keyboard, by touch and without scripts.
import type { Page } from "@playwright/test";
import { expect, expectAccessible, expectHeaderWhole, expectNoSidewaysScroll, expectOneScrollbar, test } from "./helpers";

const MOVIES = "/product-type/movies";
const count = (page: Page) => page.getByRole("status").filter({ hasText: /^\d[\d,]* (movie|disc|title)s?$/ }).first();
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;

test.describe("every state is whole", () => {
  const states = {
    search: "/search?s=the",
    "search without words": "/search",
    "nothing found": "/search?s=qqqqzzzz",
    "filters that exclude each other": `${MOVIES}?format=3d&genre=Horror&rating=G`,
    "list of movies": `${MOVIES}?view=list&decade=1980`,
    "list of discs": "/product-type/tv-shows?view=list",
    "last page": `${MOVIES}?page=999`,
    film: "/product/interstellar",
    "long title": "/product/dr-strangelove-or-how-i-learned-to-stop-worrying-and-love-the-bomb",
    "disc of a show": "/product/fallout-s2-d1",
  };
  for (const [name, path] of Object.entries(states)) {
    test(name, async ({ page }) => {
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expectNoSidewaysScroll(page);
      await expectAccessible(page);
    });
  }

  test("on a tablet nothing is too wide", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    for (const path of ["/", MOVIES, "/product-type/tv-shows", "/product-type/coming-soon", "/product/interstellar"]) {
      await page.goto(path);
      await expectNoSidewaysScroll(page);
    }
  });
});

test("the header names every link at every width, with discs in the queue", async ({ page }) => {
  test.slow(); // Eight pages with an accessibility check each.
  await page.route("**/api/queue", (route) => route.fulfill({ json: { signedIn: true, ids: ["a", "b"] } }));
  for (const width of [320, 390, 900, 1024, 1299, 1300, 1320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(MOVIES);
    await expect(page.getByRole("link", { name: "Movie Queue 2 discs", exact: true })).toBeVisible();
    if (width >= 900) await expect(page.getByRole("banner").getByRole("link", { name: "Log in", exact: true })).toBeVisible();
    await expectAccessible(page, ".site-head");
    await expectNoSidewaysScroll(page);
    if (width >= 900) await page.addStyleTag({ content: "body { width: calc(100% - 15px); }" }); // The scrollbar that headless browsers don't draw.
    await expectHeaderWhole(page);
  }
});

test("on small phones no box picture covers the words of a plan, on both pages", async ({ page }) => {
  test.skip(!isPhone(page), "side by side only on phones");
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/subscribe"]) {
      await page.goto(path);
      await expect(page.locator(".pl-plan")).toHaveCount(3);
      const covered = await page.locator(".pl-plan").evaluateAll((plans) => plans.flatMap((plan) => {
        const boxes = plan.querySelector(".pl-boxes")!.getBoundingClientRect();
        return [...plan.querySelectorAll("h2, h3, .pl-price, .pl-facts")].filter((words) => {
          const range = document.createRange();
          range.selectNodeContents(words);
          return [...range.getClientRects()].some((line) => line.right > boxes.left && line.bottom > boxes.top && line.top < boxes.bottom);
        }).map((words) => words.textContent);
      }));
      expect(covered, `${path} at ${width} px`).toEqual([]);
      await expectNoSidewaysScroll(page);
    }
  }
});

test("the poster opens large by keyboard and gives the focus back", async ({ page }) => {
  await page.goto("/product/interstellar");
  const poster = page.getByRole("button", { name: /^Poster of Interstellar/ });
  await poster.press("Enter");
  const large = page.getByRole("dialog", { name: "Interstellar" });
  await expect(large.getByRole("img", { name: "Poster of Interstellar" })).toBeInViewport({ ratio: 1 });
  await expectAccessible(page, "dialog[open]");
  await page.keyboard.press("Escape");
  await expect(large).toBeHidden();
  await expect(poster).toBeFocused();
});

test("an empty search shows where to look, and the phone menu has the Movie Queue", async ({ page }) => {
  await page.goto(MOVIES);
  await page.getByRole("link", { name: "Search", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search.getByRole("link", { name: "1980s" })).toBeVisible();
  await expectAccessible(page, "dialog[open]");
  await search.getByRole("link", { name: "1980s" }).click();
  await expect(page).toHaveURL(/decade=1980$/);
  await expect(search).toBeHidden();
  if (!isPhone(page)) return;
  await page.getByRole("link", { name: "Menu", exact: true }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Movie Queue" }).click();
  await expect(page).toHaveURL(/movie-que/);
});

test("the format marks of a disc stand beside its name, and the page keeps its height while it scrolls", async ({ page }) => {
  test.skip(!isPhone(page), "narrow columns only");
  await page.goto("/product-type/tv-shows");
  for (const width of [360, 390, 700, 768, 820]) {
    await page.setViewportSize({ width, height: 900 });
    const below = await page.locator(".season-text li a").evaluateAll((discs) => discs.filter((disc) => [...disc.querySelectorAll(".ui-format")].some((mark) => mark.getBoundingClientRect().top > disc.querySelector("b")!.getBoundingClientRect().bottom)).length);
    expect(below, `${width} px`).toBe(0);
  }
  await page.goto(MOVIES);
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await page.getByRole("link", { name: "Next" }).scrollIntoViewIfNeeded();
  expect(await height()).toBe(before);
});

test("a filter changes the address, keeps the place, and Back undoes it", async ({ page }) => {
  test.skip(isPhone(page), "phones have the sheet");
  await page.goto(MOVIES);
  const all = await count(page).textContent();
  await page.evaluate(() => scrollTo(0, 200));
  const box = page.getByRole("complementary", { name: "Filters" }).getByRole("checkbox", { name: /DVD/ });
  await box.click();
  await expect(page).toHaveURL(/\?format=dvd$/);
  await expect(count(page)).not.toHaveText(all!);
  await expect(box).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.goBack();
  await expect(count(page)).toHaveText(all!);
  await expect(box).not.toBeChecked();
});

test("chips take filters away and hand on the focus", async ({ page }) => {
  await page.goto(`${MOVIES}?format=4k&decade=1980,1990`);
  await page.getByRole("link", { name: "Remove 1980s" }).press("Enter");
  await expect(page).toHaveURL(/\?format=4k&decade=1990$/);
  await expect(page.getByRole("link", { name: "Remove 1990s" })).toBeFocused();
  await page.getByRole("link", { name: "Clear all" }).click();
  await expect(page).toHaveURL(new RegExp(`${MOVIES}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("on a phone the filters open in a sheet that says what you get", async ({ page }) => {
  test.skip(!isPhone(page), "wide screens have the column");
  await page.goto(MOVIES);
  await page.getByRole("link", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  await sheet.getByRole("checkbox", { name: /DVD/ }).click();
  await expect(page).toHaveURL(/format=dvd/);
  await expect(count(page)).toHaveText(/movies/);
  const button = sheet.getByRole("button", { name: /^Show [\d,]+ movies$/ });
  await expect(button).toHaveText(`Show ${await count(page).textContent()}`);
  await expectAccessible(page, "dialog[open]");
  await button.click();
  await expect(sheet).toBeHidden();
});

test("search answers while typing and follows the arrows", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  // People who speak to their computer would open it by accident (WCAG 2.1.4).
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Search" }).click();
  const box = page.getByRole("combobox", { name: "Search movies and shows" });
  await expect(box).toBeFocused();
  await box.fill("interstellar");
  await expect(page.getByRole("option", { name: /^Interstellar/ })).toBeVisible();
  await expectAccessible(page, "dialog[open]");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await page.getByRole("banner").getByRole("link", { name: "Search" }).click();
  await box.fill("interstellar");
  await expect(page.getByRole("option", { name: /^Interstellar/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/product\/interstellar$/);
});

test("old search links look through everything", async ({ page }) => {
  for (const old of ["/?s=fallout&post_type=product", `${MOVIES}?s=fallout`]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/search\?s=fallout$/);
    await expect(page.getByRole("main").getByRole("link", { name: /Fallout.*Season 2, disc 1/ }).first()).toBeVisible();
  }
});

test("a title page: choose a format, watch the trailer only when asked", async ({ page }) => {
  const asked: string[] = [];
  await page.route(/youtube/, (route) => { asked.push(route.request().url()); return route.fulfill({ contentType: "text/html", body: "<title>Trailer</title>" }); });
  await page.goto("/product/interstellar");
  await page.getByRole("group", { name: "Choose a format" }).getByText("Blu-ray", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /Blu-ray/ })).toBeChecked();
  await expect(page.getByRole("button", { name: /queue/i }).first()).toBeEnabled();
  expect(asked).toEqual([]);
  const trailer = page.getByRole("button", { name: "Trailer" });
  await trailer.click();
  await expect(page.locator("dialog iframe")).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog iframe")).toHaveCount(0);
  await expect(trailer).toBeFocused();
});

test("the cart is always in sight, and a low window shows the whole trailer", async ({ page }) => {
  await page.route(/youtube/, (route) => route.fulfill({ contentType: "text/html", body: "<title>Trailer</title>" }));
  await page.goto("/product/avengers-endgame");
  await expect(page.getByRole("banner").getByRole("link", { name: "Cart", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trailer" }).click();
  const video = page.locator("dialog iframe");
  await expect(video).toBeVisible();
  for (const size of [{ width: 1000, height: 640 }, { width: 1440, height: 900 }, { width: 844, height: 390 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await expectOneScrollbar(page);
    const box = (await video.boundingBox())!;
    expect(box.width / box.height, `${size.width}x${size.height}: as wide as a film`).toBeGreaterThan(1.5);
    expect(box.width / box.height).toBeLessThan(2.1);
  }
});

test("on a phone the format list and the bar at the bottom always agree", async ({ page }) => {
  test.skip(!isPhone(page), "the bar is only on small screens");
  await page.goto("/product/interstellar");
  const bar = page.getByRole("combobox", { name: "Format" });
  const list = page.getByRole("group", { name: "Choose a format" });
  await expect(bar).toHaveValue("4K UHD");
  await expect(list.getByRole("radio", { name: /4K UHD/ })).toBeChecked();
  await list.getByText("Blu-ray", { exact: true }).click();
  await expect(bar).toHaveValue("Blu-Ray");
  await bar.selectOption("4K UHD");
  await expect(list.getByRole("radio", { name: /4K UHD/ })).toBeChecked();
});

test("the keyboard reaches the content in one step", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari skips links with Tab unless a person turns that on");
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("filters, pages and titles still work", async ({ page }) => {
    await page.goto(MOVIES);
    const filters = page.getByRole("complementary", { name: "Filters" });
    await filters.getByRole("checkbox", { name: /DVD/ }).check();
    await filters.getByRole("button", { name: "Show results" }).click();
    await expect(page).toHaveURL(/format=dvd/);
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/format=dvd.*page=2/);
    await page.getByRole("main").locator('a[href^="/product/"]').first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Movie Queue" }).first()).toBeVisible();
  });
});

/** A queue that lives in the test: the pages ask it as they ask the real one, and it needs no member. */
async function memberQueue(page: Page, ids: string[] = []) {
  const queue = { ids };
  await page.route("**/api/queue", async (route) => {
    const { discIds = [] } = (route.request().postDataJSON() ?? {}) as { discIds?: string[] };
    const added = discIds.filter((id) => !queue.ids.includes(id));
    if (route.request().method() === "POST") queue.ids = [...queue.ids, ...added];
    if (route.request().method() === "DELETE") queue.ids = queue.ids.filter((id) => !discIds.includes(id));
    await route.fulfill({ json: { signedIn: true, ids: queue.ids, added } });
  });
  return queue;
}

test("a title page adds the whole season in the chosen format, and one Undo takes it out", async ({ page }) => {
  const queue = await memberQueue(page);
  await page.goto("/product/fallout-s2-d2");
  await page.locator(".title-formats label").filter({ hasText: "Blu-ray" }).click();
  const all = page.getByRole("button", { name: /^Add all 3 discs/ });
  await all.click();
  await expect(page.locator(".ui-toast")).toContainText("Fallout, Season 2: 3 discs on Blu-ray are in your queue");
  await expect(page.getByText("All 3 discs are in your queue", { exact: true })).toBeVisible();
  expect(queue.ids).toHaveLength(3);
  await expectAccessible(page, ".title-text");
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(all).toBeVisible();
  expect(queue.ids).toEqual([]);
});

test("in Shows a season adds the discs that are not queued yet, and Undo leaves the first one", async ({ page }) => {
  const queue = await memberQueue(page);
  await page.goto("/product/fallout-s2-d1");
  await page.getByRole("button", { name: /^Add all 3 discs/ }).click();
  await expect.poll(() => queue.ids.length).toBe(3);
  const [first] = queue.ids;
  queue.ids = [first!];
  await page.goto("/product-type/tv-shows");
  const season = page.locator(".season").filter({ has: page.getByRole("heading", { name: "Fallout", exact: true }) });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await season.getByRole("button", { name: /^Add the other 2 discs/ }).click();
  await expect(page.locator(".ui-toast")).toContainText(/2 discs on .+ are in your queue.*1 was there already/);
  await expect(season.getByText("All 3 discs are in your queue", { exact: true })).toBeVisible();
  expect(await height(), "nothing below moves").toBe(before);
  expect(queue.ids).toHaveLength(3);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(season.getByRole("button", { name: /^Add the other 2 discs/ })).toBeVisible();
  expect(queue.ids).toEqual([first]);
});

test("a film has no button for all discs", async ({ page }) => {
  await page.goto("/product/interstellar");
  await expect(page.getByRole("button", { name: /^Add (all|both)/ })).toHaveCount(0);
});
