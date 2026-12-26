// Can everybody do the whole job? Every page and state against axe, at 320 px, and the jobs of a member and of staff with the
// keyboard alone. The pages are in accessibility-pages.ts. What was checked by hand is in docs/evidence/accessibility.md.
// The members come from scripts/dev/account-states.ts: members.ts makes one set before the tests, and a test that changes
// something makes its own with `fresh`.
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Cookie, Locator, Page } from "@playwright/test";
import { E2E, ENTRIES, JOURNEY, STAFF_CATALOG } from "./accessibility-pages";
import { expect, expectAccessible, expectOneScrollbar, test as base } from "./helpers";
import { makeMembers, PASSWORD } from "./members";

const loginFile = (member: string) => join(process.env.E2E_LOGINS!, `${member}.json`);

/**
 * `as("waiting")` logs this page in as the member in that state who is there for all tests. A login is kept for all workers: the shop
 * refuses an account that logs in too often.
 * `fresh("waiting")` makes a new one for this test alone, logs in, and gives the start of the email address.
 */
const test = base.extend<{ login: (member: string) => Promise<void>; as: (state: string) => Promise<void>; fresh: (state: string) => Promise<string> }>({
  login: async ({ browser, context }, use, info) => {
    await use(async (member) => {
      const file = loginFile(member);
      if (!existsSync(file)) {
        const other = await browser.newContext({ baseURL: info.project.use.baseURL });
        const page = await other.newPage();
        await page.goto("/my-account");
        await page.getByLabel("Email or username").fill(`${member}@example.com`);
        await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
        await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
        const inside = member.endsWith("staff") ? page.getByRole("heading", { level: 1, name: "Today" }) : page.getByRole("main").getByRole("button", { name: "Log out" });
        await expect(inside, `${member} can't log in`).toBeVisible();
        const own = `${file}.${info.workerIndex}`;
        writeFileSync(own, JSON.stringify(await other.cookies()));
        renameSync(own, file); // Whole or not there, also for a worker that reads it now.
        await other.close();
      }
      await context.addCookies(JSON.parse(readFileSync(file, "utf8")) as Cookie[]);
    });
  },
  as: async ({ login }, use) => use((state) => login(`${E2E}${state}`)),
  fresh: async ({ login }, use, info) => {
    await use(async (state) => {
      const prefix = `${E2E}${info.parallelIndex}-`; // Tests at the same time never share one.
      makeMembers(prefix, state);
      rmSync(loginFile(`${prefix}${state}`), { force: true });
      await login(`${prefix}${state}`);
      return `${prefix}${state}`;
    });
  },
});
test.skip(Boolean(process.env.E2E_BASE_URL || process.env.E2E_NO_MEMBERS), "needs its own members in a database named choovie_ and one letter");
test.skip(({ browserName }) => browserName !== "chromium", "the rules are the same in every browser");
// A page that answers 404 is logged by the browser.
test.use({ allowErrors: [/status of 404/] });

const main = (page: Page) => page.getByRole("main");
const focused = (page: Page) => page.locator(":focus");
const said = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text }).first()).toBeAttached();

test("every page is in the table", () => {
  const routes = readdirSync("src/app", { recursive: true, encoding: "utf8" })
    .filter((file) => /(^|\/)page\.tsx$/.test(file))
    .map((file) => `/${file.replace(/\/?page\.tsx$/, "").replace(/\([^/]+\)\/?/g, "")}`);
  const checked = new Set([...ENTRIES.map((entry) => entry.route), ...JOURNEY, ...STAFF_CATALOG]);
  expect(routes.filter((route) => !checked.has(route)), "add these pages to e2e/accessibility-pages.ts").toEqual([]);
  expect([...checked].filter((route) => !routes.includes(route)), "these pages are gone").toEqual([]);
});

test.describe("axe and 320 px", () => {
  for (const entry of ENTRIES) {
    test(`${entry.path} ${[entry.as, entry.state].filter(Boolean).join(", ")}`, async ({ page, as, isMobile }) => {
      const phone = (page.viewportSize()?.width ?? 0) < 900 || isMobile;
      test.skip(entry.only === "phone" ? !phone : entry.only === "desktop" ? phone : false);
      if (entry.as) await as(entry.as);
      const answer = await page.goto(entry.path, { waitUntil: "load" });
      expect(answer?.status()).toBe(entry.status ?? 200);
      await expect(page.locator("h1").first()).toBeAttached();
      // Next sends slow parts of a page later and puts them in the place of this mark.
      await expect(page.locator('template[id^="B:"]')).toHaveCount(0);
      // Until the scripts run, a click does nothing or loads another page.
      if (entry.act) await page.waitForLoadState("networkidle");
      await entry.act?.(page);
      await expect(page).toHaveTitle(/\S/);
      await expectAccessible(page);
      const usual = page.viewportSize()!;
      // A small laptop, a window with the page zoomed in, and a phone on its side.
      for (const size of [usual, ...(phone ? [{ width: 844, height: 390 }] : [{ width: 1280, height: 640 }, { width: 1000, height: 560 }])]) {
        await page.setViewportSize(size);
        await expectOneScrollbar(page);
      }
      await page.setViewportSize(usual);
      if (!phone) return;
      // 320 px is a phone of the smallest size, and a window of 1280 px at 400 % zoom.
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await tooWide(page), "wider than 320 px").toEqual([]);
      await page.addStyleTag({ content: TEXT_SPACING });
      expect(await tooWide(page), "wider than 320 px with more space in the text").toEqual([]);
    });
  }
});

/** What a reader may set, from WCAG 1.4.12. */
const TEXT_SPACING = "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }";

/** What makes the page scroll sideways. */
const tooWide = (page: Page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= width) return [];
  const wide = [...document.querySelectorAll("body *")].filter((node) => node.getBoundingClientRect().right > width + 1);
  return ["The page scrolls sideways", ...wide.slice(0, 5).map((node) => node.outerHTML.slice(0, 120))];
});

/** Presses Tab through the page. Every stop must be seen: on the screen, and not under a bar or a message (WCAG 2.4.11). */
async function expectFocusInSight(page: Page, stops: number, key = "Tab"): Promise<void> {
  const hidden: string[] = [];
  for (let stop = 0; stop < stops; stop += 1) {
    await page.keyboard.press(key);
    const problem = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const box = element.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) return null; // Only for screen readers.
      const points = [0.1, 0.5, 0.9].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [box.left + box.width * x, box.top + box.height * y] as const));
      const seen = points.some(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return top !== null && (element.contains(top) || top.contains(element) || top.closest("label")?.control === element);
      });
      return seen ? null : `${element.getAttribute("aria-label") ?? element.textContent?.trim()} at ${Math.round(box.top)}`;
    });
    if (problem) hidden.push(problem);
  }
  expect(hidden, "focus is out of sight").toEqual([]);
}

test("in a list and on a title page no bar hides the focus, forwards or backwards", async ({ page }) => {
  for (const size of [{ width: 390, height: 844 }, { width: 320, height: 256 }]) {
    await page.setViewportSize(size);
    for (const path of ["/product-type/movies", "/product-type/tv-shows", "/product/fallout-s2-d1"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await main(page).locator("a, button").last().focus();
      await expectFocusInSight(page, 45, "Shift+Tab");
    }
    await main(page).getByRole("link", { name: "Shows", exact: true }).focus();
    await expectFocusInSight(page, 45);
  }
});

test("add a whole season with the keyboard: the focus stays in its place", async ({ page, fresh }) => {
  await fresh("no-plan");
  await page.goto("/product-type/tv-shows?sort=name", { waitUntil: "networkidle" });
  const add = main(page).getByRole("button", { name: /^Add all 3 discs/ }).first();
  const name = /: (.*)$/.exec((await add.textContent())!)![1]!;
  await add.press("Enter");
  await said(page, `${name}: 3 discs on`);
  await expect(focused(page)).toHaveText("All 3 discs are in your queue");
  await page.keyboard.press("Control+z");
  await said(page, `${name}: 3 discs are out of your queue`);
  await expect(focused(page)).toHaveText(`Add all 3 discs: ${name}`);
});

test.describe("the queue with the keyboard", () => {
  test("the focus is never under the bar or a message", async ({ page, as }) => {
    await as("ready-1");
    for (const size of [{ width: 390, height: 844 }, { width: 320, height: 256 }]) {
      await page.setViewportSize(size);
      await page.goto("/movie-que", { waitUntil: "networkidle" });
      await expectFocusInSight(page, 40);
    }
  });

  test("move, remove and undo keep the focus and say what happened", async ({ page, fresh }) => {
    await fresh("overdue");
    await page.goto("/movie-que", { waitUntil: "networkidle" });
    const grip = (place: number) => main(page).getByRole("button", { name: new RegExp(`^Move .*, number ${place} of `) });
    const name = async (place: number) => /^Move (.*), number/.exec((await grip(place).getAttribute("aria-label"))!)![1]!;
    const second = await name(2);
    await grip(2).focus();
    await page.keyboard.press("ArrowUp");
    await expect(grip(1)).toBeFocused();
    await said(page, `${second} is now number 1 of`);
    const third = await name(3);
    await main(page).getByRole("button", { name: `Move ${third} to the top` }).press("Enter");
    await expect(grip(1)).toBeFocused();
    await said(page, `${third} is now number 1 of`);

    await main(page).getByRole("button", { name: `Remove ${third}`, exact: true }).press("Enter");
    await said(page, `${third} is out of your queue`);
    await expect(grip(1)).toBeFocused();
    // The message waits for people who need longer than a few seconds.
    await page.waitForTimeout(6500);
    await page.keyboard.press("Control+z");
    await said(page, `${third} is back in your queue`);
    await expect(grip(1)).toBeFocused();
    expect(await name(1)).toBe(third);

    // Without the arrow keys: the list of places.
    await grip(2).press("Enter");
    await page.getByRole("dialog").getByRole("button", { name: "To the top" }).press("Enter");
    await expect(grip(1)).toBeFocused();
    await grip(1).press("Enter");
    await page.keyboard.press("Escape");
    await expect(grip(1)).toBeFocused();
  });
});

test("add from the list, change your mind: the focus stays on the button", async ({ page, fresh }) => {
  await fresh("no-plan");
  await page.goto("/product-type/movies?sort=name", { waitUntil: "networkidle" });
  const add = main(page).getByRole("button", { name: /^Add .* to your queue$/ }).first();
  const name = /^Add (.*) to your queue$/.exec((await add.getAttribute("aria-label"))!)![1]!;
  await add.press("Enter");
  await said(page, `${name} on`);
  await expect(focused(page)).toHaveAccessibleName(new RegExp(`${escape(name)}.*your queue`));
  await page.getByRole("button", { name: "Undo" }).press("Enter");
  await said(page, `${name} is out of your queue`);
  await expect(focused(page)).toHaveAccessibleName(`Add ${name} to your queue`);
});
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("a menu closes with Escape or its button and gives the focus back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "networkidle" });
  const menu = page.getByRole("banner").getByRole("link", { name: "Menu" });
  await menu.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test("a member's whole job with the keyboard", async ({ page }, info) => {
  test.setTimeout(90_000);
  const key = (name: string | RegExp) => main(page).getByRole("button", { name }).first().press("Enter");
  const open = async (name: string | RegExp, url: string | RegExp) => {
    await main(page).getByRole("link", { name }).first().press("Enter");
    await page.waitForURL(url);
    await expect(page.locator("h1").first()).toBeVisible();
  };

  // The skip link is the first stop and goes past the header.
  await page.goto("/subscribe", { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  await expect(focused(page)).toHaveText("Skip to content");
  await page.keyboard.press("Enter");
  await expect(main(page)).toBeFocused();

  // Choose a plan, use a code, make an account, pay.
  await page.goto("/subscribe/start?plan=cinematic-gold", { waitUntil: "networkidle" });
  await main(page).getByText("Have a discount code?").press("Enter");
  await page.getByLabel("Discount code").fill("20OFF");
  await page.keyboard.press("Enter");
  await said(page, /20% off with code 20OFF\. You pay \$\d+\.\d\d today/);
  await expect(focused(page)).toHaveText("Remove code");
  await page.keyboard.press("Enter");
  await said(page, /^No discount code/);
  await expect(focused(page)).toHaveText("Have a discount code?");
  await key(/^Create account/);
  await expect(page.getByLabel("Email address")).toBeFocused();
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
  // Typed or pasted: a paste goes in like any other text.
  await page.getByLabel("Email address").fill(`new-${info.project.name}-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("a-long-password");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "2. Payment" })).toBeFocused();
  await said(page, "You are logged in");
  await key(/^Pay /);
  await page.waitForURL("**/subscribe/welcome");
  await expect(page).toHaveTitle(/\S/);
  await expectAccessible(page);

  // Fill the queue with the discs of two orders.
  await page.goto("/product-type/movies?format=4k", { waitUntil: "networkidle" });
  for (let disc = 0; disc < 12; disc += 1) {
    const add = main(page).getByRole("button", { name: /^Add .* to your queue$/ }).first();
    const name = (await add.getAttribute("aria-label"))!;
    await add.press("Enter");
    await expect(main(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  }

  // Place both orders.
  for (const order of [1, 2]) {
    await page.goto("/movie-que", { waitUntil: "networkidle" });
    await key(new RegExp(`^Place order ${order}`));
    await page.waitForURL("**/checkout");
    await page.waitForLoadState("networkidle");
    if (order === 1) {
      const priority = page.getByRole("radio", { name: /Priority/ });
      await priority.focus();
      await page.keyboard.press("Space");
      await said(page, /^\$\d+\.\d\d today/);
      await page.keyboard.press("ArrowUp");
      await said(page, "$0.00 today");
      await key(/^Place order/);
      await expect(page.getByLabel("Full name")).toBeFocused();
      await page.getByLabel("Full name").fill("Ada Lindqvist");
      await page.getByLabel("Street address").fill("2240 N Farwell Ave");
      await page.getByLabel("City").fill("Milwaukee");
      await page.getByLabel("State").selectOption("WI");
      await page.getByLabel("ZIP code").fill("53202");
    } else {
      await expect(page.getByLabel("Street address"), "nobody types an address twice (3.3.7)").toHaveValue("2240 N Farwell Ave");
    }
    await page.getByRole("checkbox", { name: /terms and conditions/ }).press("Space");
    await key(/^Place order/);
    await page.waitForURL("**/checkout/placed/**");
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page).toHaveTitle(/\S/);
    await expectAccessible(page);
  }

  // Read where the box is, then pause and cancel the plan.
  await page.goto("/my-account", { waitUntil: "networkidle" });
  await expect(page.locator('.acc-route [aria-current="step"]')).toBeAttached();
  await open("Plan", "**/subscriptions");
  await page.waitForLoadState("networkidle");
  await key("Cancel plan");
  await page.keyboard.press("Escape");
  await expect(main(page).getByRole("button", { name: "Cancel plan" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel plan" }).press("Enter");
  await said(page, /plan ends/i);
  await expect(page.locator("h1")).toBeFocused();
});

test("report a damaged disc with the keyboard", async ({ page, fresh }) => {
  await fresh("label-fee");
  await page.goto("/my-account/orders", { waitUntil: "networkidle" });
  await main(page).getByRole("button", { name: "Report a damaged disc" }).press("Enter");
  const dialog = page.getByRole("dialog");
  const discs = await dialog.getByRole("radio").count();
  await dialog.getByRole("button", { name: "Report damage" }).press("Enter");
  await expect(dialog.getByRole("radio").first()).toBeFocused();
  await page.keyboard.press("Space");
  await dialog.getByRole("button", { name: "Report damage" }).press("Enter");
  await said(page, "Damage reported");
  expect(discs).toBeGreaterThan(1);
});

test.describe("staff with keyboard and scanner", () => {
  const codes = async (list: Locator) => (await list.allInnerTexts()).filter((code) => /^CH-/.test(code));

  test("pack, ship, deliver", async ({ page, as, fresh }) => {
    const member = await fresh("box-ready");
    await as("staff");
    await page.goto(`/staff/orders?view=ready&q=${member}`, { waitUntil: "networkidle" });
    await main(page).getByRole("link", { name: /^\d+$/ }).first().press("Enter");
    await page.waitForURL("**/staff/boxes/*");
    await page.waitForLoadState("networkidle");
    await expect(page.getByLabel("Scan a disc code")).toBeFocused();
    await page.keyboard.type("CH-NOPE\n");
    await said(page, /^Not accepted/);
    for (const code of await codes(main(page).locator(".st-discs .st-code"))) await page.keyboard.type(`${code}\n`);
    await expect(page.getByLabel("USPS tracking number")).toBeFocused({ timeout: 15_000 });
    await said(page, "The box is complete");
    // Every box has a number of its own.
    await page.keyboard.type(`94001118${String(Date.now()).padStart(14, "0")}\n`);
    await said(page, /is shipped/);
    await expect(focused(page)).not.toHaveCount(0);
    await main(page).getByRole("button", { name: "Mark as delivered" }).press("Enter");
    await said(page, /is delivered/);
    await expect(focused(page)).not.toHaveCount(0);
  });

  test("check in, with every condition in reach of the arrow keys", async ({ page, as, fresh }) => {
    const member = await fresh("returning");
    await as("staff");
    await page.goto(`/staff/orders?view=returning&q=${member}`, { waitUntil: "networkidle" });
    await main(page).getByRole("link", { name: /^\d+$/ }).first().press("Enter");
    await page.waitForURL("**/staff/boxes/*");
    await page.waitForLoadState("networkidle");
    const lost = main(page).getByRole("button", { name: "Mark as lost" }).first();
    await main(page).getByText("Damaged or lost").first().press("Enter");
    await lost.press("Enter");
    await expect(main(page).getByRole("button", { name: "Yes, mark as lost" })).toBeFocused();
    await main(page).getByRole("button", { name: "No", exact: true }).press("Enter");
    await expect(lost).toBeFocused();
    await page.getByRole("radio", { name: "Good" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Damaged" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "Good" })).toBeChecked();
    await page.getByLabel("Scan a disc code").focus();
    for (const code of await codes(main(page).locator(".st-discs .st-code"))) await page.keyboard.type(`${code}\n`);
    await expect(main(page).getByText("This box is finished")).toBeVisible({ timeout: 15_000 });
    await expect(focused(page)).not.toHaveCount(0);
  });
});

test.describe("the staff menu", () => {
  const side = (page: Page) => page.locator(".st-side");
  const width = (page: Page) => side(page).evaluate((menu) => menu.getBoundingClientRect().width);

  test("folds with the button and with Ctrl+B, says each name on focus, and stays folded on the next page", async ({ page, as, isMobile }) => {
    test.skip(isMobile);
    await as("staff");
    await page.goto("/staff", { waitUntil: "networkidle" });
    expect(await width(page)).toBe(232);
    const fold = side(page).getByRole("button", { name: "Fold the menu" });
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await fold.press("Enter");
    const open = side(page).getByRole("button", { name: "Open the menu" });
    await expect(open).toBeFocused();
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => width(page)).toBe(64);

    // The words are gone for the eye only. The name comes back beside the icon, and Escape takes it away.
    await expect(side(page).getByRole("link", { name: "Titles and stock" })).toBeAttached();
    await side(page).getByRole("link", { name: "Go to the shop" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(".st-tip")).toHaveText(/^Log out /);
    await page.keyboard.press("Escape");
    await expect(page.locator(".st-tip")).toHaveCount(0);

    // The server draws it folded at once, so nothing jumps on the next page.
    expect(await (await page.request.get("/staff/orders")).text()).toContain('class="st-app" data-side="folded"');
    await page.goto("/staff/check-in", { waitUntil: "networkidle" });
    await expect(page.getByLabel("Scan a disc code")).toBeFocused();
    await page.keyboard.press("Control+b"); // Some scanners send this before a code.
    await expect(page.getByLabel("Scan a disc code")).toBeFocused();
    expect(await width(page)).toBe(64);
    await side(page).getByRole("link", { name: "Emails" }).focus();
    await page.keyboard.press("Control+b");
    await expect.poll(() => width(page)).toBe(232);
    await expect(side(page).getByRole("button", { name: "Fold the menu" })).toBeVisible();
  });

  test("starts folded on a narrow window, until somebody opens it", async ({ page, as, isMobile }) => {
    test.skip(isMobile);
    await as("staff");
    await page.setViewportSize({ width: 1000, height: 640 });
    await page.goto("/staff", { waitUntil: "networkidle" });
    expect(await width(page)).toBe(64);
    // Every page and the way out are in sight without scrolling the menu.
    expect(await side(page).evaluate((menu) => menu.scrollHeight - menu.clientHeight)).toBeLessThanOrEqual(0);
    await side(page).getByRole("link", { name: "Find a box" }).press("Enter");
    const field = page.getByRole("dialog", { name: "Find a box" }).getByLabel("Box number, disc code or tracking number");
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(side(page).getByRole("link", { name: "Find a box" })).toBeFocused();
    await side(page).getByRole("button", { name: "Open the menu" }).click();
    await page.reload();
    expect(await width(page)).toBe(232);
  });

  test("on a phone: the four daily pages under the thumb, the rest in the menu, and no bar hides the focus", async ({ page, as, isMobile }) => {
    test.skip(!isMobile);
    await as("staff");
    await page.goto("/staff", { waitUntil: "networkidle" });
    const bar = page.getByRole("navigation", { name: "Daily work" });
    for (const link of await bar.getByRole("link").all()) {
      const box = (await link.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    }
    await bar.getByRole("link", { name: /^Fees/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Fees" })).toBeVisible();
    await expect(bar.getByRole("link", { name: /^Fees/ })).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu.getByRole("link")).toHaveText([/^Today/, /^Orders/, /^Check in/, /^Fees/, "Titles and stock", "Discount codes", "Members", "Emails", "Jobs", "Activity", "Go to the shop"]);
    await menu.getByRole("link", { name: "Members" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
    await expect(menu).toHaveCount(0);
    for (const size of [{ width: 390, height: 844 }, { width: 320, height: 480 }]) {
      await page.setViewportSize(size);
      for (const path of ["/staff", "/staff/orders"]) {
        await page.goto(path, { waitUntil: "networkidle" });
        await expectFocusInSight(page, 40);
        await expectFocusInSight(page, 25, "Shift+Tab");
      }
    }
  });

  test("log out ends the login", async ({ page, fresh, isMobile }) => {
    await fresh("staff");
    await page.goto("/staff", { waitUntil: "networkidle" });
    if (isMobile) await page.getByRole("button", { name: "Menu" }).click();
    await (isMobile ? page.getByRole("dialog") : side(page)).getByRole("button", { name: "Log out" }).click();
    await expect(page.getByLabel("Email or username")).toBeVisible();
    await page.goto("/staff");
    await expect(page).toHaveURL(/\/my-account\?next=%2Fstaff$/);
  });
});

test("staff find the staff area in the header, and everything fits beside it", async ({ page, as }) => {
  await as("staff");
  for (const width of [390, 900, 1299, 1300, 1479, 1480]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/product-type/movies", { waitUntil: "networkidle" });
    const outside = await page.getByRole("banner").getByRole("link").evaluateAll((links) => links.filter((link) => {
      const box = link.getBoundingClientRect();
      return box.width > 0 && (box.left < 0 || box.right > document.documentElement.clientWidth);
    }).map((link) => link.textContent));
    expect(outside, `cut off at ${width} px`).toEqual([]);
    const tools = page.locator(".site-tools");
    const nav = page.locator(".site-nav");
    if (width >= 900) expect((await nav.boundingBox())!.x + (await nav.boundingBox())!.width, `the menu touches the buttons at ${width} px`).toBeLessThan((await tools.boundingBox())!.x);
  }
  await page.getByRole("banner").getByRole("link", { name: "Staff area" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
});

test("forced colors and more contrast", async ({ page, as }) => {
  await as("overdue");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ forcedColors: "active", contrast: "more", reducedMotion: "reduce" });
  await page.goto("/my-account", { waitUntil: "networkidle" });
  const look = (selector: string, property: string) => page.locator(selector).first().evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
  // Backgrounds and shadows are gone, so the open tab and the reached steps need marks of their own.
  expect(await look(".acc-tabs [aria-current]", "text-decoration-line")).toBe("underline");
  expect(await look('.acc-route [data-state="done"]', "border-top-width")).not.toBe(await look(".acc-route li:last-child", "border-top-width"));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-muted").trim())).toBe("#dedcf0");
  // The chosen view and format, and the ground the white logo is drawn for.
  await page.goto("/product-type/movies");
  expect(await look(".cat-views [aria-current]", "border-top-width")).toBe("3px");
  expect(await look(".site-logo img", "background-color")).toBe("rgb(2, 0, 23)");
  await page.goto("/product/fallout-s2-d1");
  expect(await look(".title-formats [data-on]", "border-top-width")).toBe("3px");
});
