// Staff titles, copies, members, codes, emails, jobs and log in a real browser. Everything a test changes, it puts back.
// Makes its own staff account in the database of .env or DATABASE_URL, so it never runs against an address outside.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser, Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { expect, expectAccessible, expectNoSidewaysScroll, test as base } from "./helpers";

type Login = Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;

const test = base.extend<object, { login: Login }>({
  login: [
    async ({ browser }, use, info) => {
      const folder = mkdtempSync(join(tmpdir(), "choovie-e2e-"));
      const file = join(folder, "login.txt");
      const email = `e2e-staff-${info.project.name}-${info.parallelIndex}@example.com`;
      try {
        execFileSync("npm", ["run", "-s", "make-staff", "--", email, "--admin", "--name", "Browser Test", "--out", file], { stdio: "pipe" });
        const password = readFileSync(file, "utf8").split("\n")[1]!;
        const page = await browser.newPage({ baseURL: info.project.use.baseURL });
        await page.goto("/my-account", { waitUntil: "networkidle" });
        const form = page.locator("form").filter({ has: page.locator('input[name="identifier"]') });
        await form.locator('input[name="identifier"]').fill(email);
        await form.locator('input[name="password"]').fill(password);
        await form.locator('button[type="submit"]').click();
        await expect(page.locator('input[name="identifier"]')).toHaveCount(0);
        const state = await page.context().storageState();
        await page.close();
        await use(state);
      } finally {
        rmSync(folder, { recursive: true });
      }
    },
    { scope: "worker", timeout: 60_000 },
  ],
  storageState: async ({ login }, use) => use(login),
});
test.skip(Boolean(process.env.E2E_BASE_URL), "needs the database");

// Messages about the test tool, not about our pages: Firefox without a window skips page transitions, and the tool may not run
// scripts in the mail frame either. One pattern, because Playwright reads a longer list as "value, settings".
const NOT_OURS = "Skipped ViewTransition due to document being hidden|Blocked script execution in 'about:srcdoc'|post ?message.*(origin|recipient)";
test.use({ allowErrors: [new RegExp(NOT_OURS, "i")] });

const PROJECTS = ["chromium-desktop", "firefox-desktop", "webkit-desktop", "chromium-phone", "firefox-phone", "webkit-phone"];
/** A title with a copy on the shelf. Each browser takes its own, so they do not meet. */
async function openTitle(page: Page, project: string, place = 0): Promise<void> {
  const nth = PROJECTS.indexOf(project) * 3 + place;
  await page.goto("/staff/titles?show=movies");
  const inStock = page.getByRole("row").filter({ hasText: /[2-9] of \d/ });
  await inStock.nth(nth).locator('a[href^="/staff/titles/"]').click({ timeout: 5000 });
  await page.waitForURL(/\/staff\/titles\/[a-z0-9-]+$/);
}

/** No word of a dialog is cut off at its side. */
const expectWholeText = async (dialog: Locator) =>
  expect(await dialog.evaluate((box) => [...box.querySelectorAll("*")].filter((node) => { const r = node.getBoundingClientRect(); const b = box.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; }).map((node) => node.outerHTML.slice(0, 80)))).toEqual([]);

for (const path of ["/staff/titles", "/staff/titles/new", "/staff/titles?sort=low&show=low", "/staff/titles?q=zzzz", "/staff/members", "/staff/members?show=staff", "/staff/codes", "/staff/emails", "/staff/jobs", "/staff/log"]) {
  test(`${path} is accessible and fits on a phone, a tablet and a desk`, async ({ page, isMobile }) => {
    for (const width of isMobile || page.viewportSize()!.width < 800 ? [390] : [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect((await page.goto(path))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expectNoSidewaysScroll(page);
      await expectAccessible(page);
    }
  });
}

test("one title, its facts and its labels are accessible and fit", async ({ page }, info) => {
  await openTitle(page, info.project.name, 1);
  const address = page.url();
  const outside: string[] = [];
  page.on("request", (request) => { if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(address).origin) outside.push(request.url()); });
  for (const path of [address, `${address}/edit`, `${address}/labels`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
  }
  expect(outside, "barcodes and labels are drawn here, without another service").toEqual([]);
});

test("a copy is changed with the keyboard alone, and undone", async ({ page }, info) => {
  await openTitle(page, info.project.name);
  const row = page.getByRole("row").filter({ hasText: "available" }).first();
  const code = (await row.getByRole("link").first().innerText()).trim();
  const copy = page.getByRole("row").filter({ hasText: code });
  const change = copy.getByRole("button", { name: `Change ${code}` });
  await change.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: `${code} is available` });
  await expect(dialog).toBeVisible();
  await expectWholeText(dialog);
  for (const choice of ["damaged", "lost", "retired"]) await expect(dialog.getByText(choice, { exact: true })).toBeInViewport({ ratio: 1 });
  await expectAccessible(page, '[role="dialog"], dialog[open]');
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(change).toBeFocused();

  await page.keyboard.press("Enter");
  await dialog.getByRole("radio", { name: /damaged/ }).focus();
  await page.keyboard.press("Space");
  await dialog.getByLabel("Reason").focus();
  await page.keyboard.type("Browser test");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(copy).toContainText("damaged");
  await expect(copy).toContainText("Browser test");
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(copy).toContainText("available");
  await expect(copy).not.toContainText("Browser test");
});

test("copies added by mistake are taken back; a scanned code opens its copy", async ({ page }, info) => {
  await openTitle(page, info.project.name, 1);
  const panel = page.locator("section").filter({ has: page.getByLabel("New copies") }).first();
  const rows = panel.getByRole("row");
  const before = await rows.count();
  await panel.getByLabel("New copies").fill("2");
  await panel.getByRole("button", { name: "Add copies" }).click();
  await expect(rows).toHaveCount(before + 2);
  await expect(panel.getByRole("link", { name: /label/i }).first()).toBeVisible();
  await panel.getByRole("button", { name: /Undo, these were a mistake/ }).click();
  await expect(rows).toHaveCount(before);

  const code = (await rows.filter({ hasText: "available" }).first().getByRole("link").first().innerText()).trim();
  await page.goto("/staff/titles");
  const search = page.getByRole("main").getByRole("searchbox", { name: "Name or disc code" });
  await search.fill(code.toLowerCase());
  await search.press("Enter"); // what a scanner sends
  await page.waitForURL(new RegExp(`copy=${code}`));
  await expect(page.getByRole("main").getByText(`${code} is available`)).toBeVisible();
});

test.describe("a new title", () => {
  test.use({ allowErrors: [new RegExp(`${NOT_OURS}|404`, "i")] });
  test("a new movie is added, gets its poster and is in the shop; then it is hidden again", async ({ page }, info) => {
    const name = `Browser Test ${info.project.name} ${Date.now()}`;
    await page.goto("/staff/titles");
    await page.getByRole("link", { name: "Add a title" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Add a title" })).toBeVisible();
    // The season fields are only there for a TV disc.
    await expect(page.getByLabel("Season", { exact: true })).toBeHidden();
    await page.getByRole("radio", { name: "One disc of a TV season" }).check();
    await expect(page.getByLabel("Season", { exact: true })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("radio", { name: "Movie" }).check();
    await page.getByLabel("Replacement cost").fill("zero");
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Add title" }).click();
    await expect(page.getByText(/Enter a replacement cost/)).toBeVisible();
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue(name); // Nothing typed is lost after a "no".
    await page.getByLabel("Replacement cost").fill("$24.99");
    await page.getByLabel("Copies you have").fill("2");
    await page.getByRole("button", { name: "Add title" }).click();
    await page.waitForURL(/\?added=1$/);
    await expect(page.getByText(`${name} is added`)).toBeVisible();
    await expect(page.getByText("Not in the shop: no poster")).toBeVisible();
    const address = new URL(page.url()).pathname.replace("/staff/titles/", "/product/");
    expect((await page.request.get(address)).status()).toBe(404);

    await page.getByRole("button", { name: "Add the poster" }).click();
    await expect(page.getByText("Choose a picture first.")).toBeVisible();
    await page.getByLabel("Poster", { exact: true }).setInputFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no picture") });
    await page.getByRole("button", { name: "Add the poster" }).click();
    await expect(page.getByText(/not a picture your browser can read/)).toBeVisible();
    // As big as a scan: the browser makes it smaller before it is sent.
    const scan = await sharp({ create: { width: 2400, height: 3600, channels: 3, background: "#7a2f8f", noise: { type: "gaussian", mean: 110, sigma: 40 } } }).png({ compressionLevel: 1 }).toBuffer();
    expect(scan.length).toBeGreaterThan(5_000_000);
    await page.getByLabel("Poster", { exact: true }).setInputFiles({ name: "scan.png", mimeType: "image/png", buffer: scan });
    await page.getByRole("button", { name: "Add the poster" }).click();
    await expect(page.getByRole("button", { name: "Change the poster" })).toBeVisible();
    await expect(page.getByText(/Poster saved.*in the shop now/)).toBeVisible();
    await expect(page.getByText("Not in the shop: no poster")).toBeHidden();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);

    expect((await page.goto(address))?.status()).toBe(200);
    const poster = page.getByRole("main").locator("img").first();
    await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
    await page.goBack();
    await page.getByRole("button", { name: "Hide from the shop" }).click();
    await expect(page.getByText("Hidden from the shop", { exact: true })).toBeVisible();
  });
});

test.describe("hidden titles", () => {
  test.use({ allowErrors: [new RegExp(`${NOT_OURS}|404`, "i")] });
  test("a hidden title is gone from the shop at once, and back after undo", async ({ page }, info) => {
    // From the end of the home page, so it is a title that other tests do not use. Loading the page also fills the server's memory.
    const home = async () => [...new Set((await (await page.request.get("/")).text()).match(/\/product\/[a-z0-9-]+/g))];
    const address = (await home()).at(-1 - PROJECTS.indexOf(info.project.name))!;
    const slug = address.split("/").pop()!;
    await page.goto(`/staff/titles/${slug}`);
    const name = await page.getByRole("heading", { level: 1 }).innerText();
    const status = async () => (await page.request.get(address)).status();
    // Hiding takes the title out of the search index and showing writes it again, so the last line below proves both.
    const found = async () => (await (await page.request.get(`/api/search?limit=20&s=${encodeURIComponent(name)}`)).text()).includes(`"${slug}"`);
    const listed = async () => (await (await page.request.get(`/search?s=${encodeURIComponent(name)}`)).text()).includes(address);
    expect([await status(), await found(), await listed()]).toEqual([200, true, true]);
    await page.getByRole("button", { name: "Hide from the shop" }).click();
    await expect(page.getByText("Hidden from the shop", { exact: true })).toBeVisible();
    expect([await status(), await found(), await listed(), (await home()).includes(address)]).toEqual([404, false, false, false]);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Hide from the shop" })).toBeVisible();
    expect([await status(), await found(), await listed(), (await home()).includes(address)]).toEqual([200, true, true, true]);
  });
});

test("the daily job asks first; a question from the contact form can be read", async ({ page, baseURL }, info) => {
  await page.goto("/staff/jobs");
  await page.getByRole("button", { name: "Run the daily job now" }).click();
  const dialog = page.getByRole("dialog", { name: "Run the daily job now?" });
  await expect(dialog).toContainText("can't be taken back");
  await expectWholeText(dialog);
  await expectAccessible(page, '[role="dialog"], dialog[open]');
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  const asker = `Asker ${info.project.name} ${Date.now()}`;
  const sent = await page.request.post("/api/contact", { headers: { origin: new URL(baseURL!).origin }, data: { name: asker, email: `${info.project.name}-${Date.now()}@example.com`, question: "Is <b>this</b> shown as text?" } });
  expect(sent.status()).toBe(200);
  await page.goto("/staff/emails");
  await page.getByRole("link", { name: new RegExp(asker) }).first().click();
  const mail = page.frameLocator("iframe");
  await expect(mail.getByText("Is <b>this</b> shown as text?")).toBeVisible();
  await expectAccessible(page);
});

test("a visitor is sent to the login, and back afterwards", async ({ browser, baseURL }) => {
  const visitor = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  for (const path of ["titles", "members", "codes", "emails", "jobs", "log"]) {
    const answer = await visitor.request.get(`/staff/${path}?page=2`, { maxRedirects: 0 });
    expect([answer.status(), answer.headers().location], path).toEqual([307, `/my-account?next=${encodeURIComponent(`/staff/${path}?page=2`)}`]);
  }
  await visitor.close();
});
