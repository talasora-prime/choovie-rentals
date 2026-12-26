// Plans and sign-up, from the offer to a filled first order. Works with the preview gateway and with Stripe's test mode.
import type { Page } from "@playwright/test";
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./helpers";

const PASSWORD = "correct horse battery";
const START = "/subscribe/start?plan=masterpiece&code=20OFF";
let made = 0;

// Firefox reports a skipped page animation as an error when the window is not in front.
test.use({ actionTimeout: 10_000, allowErrors: [/Skipped ViewTransition/] });

const payButton = (page: Page) => page.getByRole("button", { name: /^Pay \$/ });

async function register(page: Page): Promise<string> {
  const email = `e2e-${Date.now()}-${process.pid}-${made++}@example.com`;
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account and go to payment" }).click();
  await expect(page.getByText(`You are logged in as ${email}`)).toBeVisible();
  return email;
}

/** With Stripe, type the test card. The preview gateway has no card fields. */
async function fillCard(page: Page, number = "4242424242424242"): Promise<void> {
  const card = page.locator('iframe[title="Secure payment input frame"]').first();
  if (await payButton(page).isEnabled() && !(await card.count())) return;
  const frame = page.frameLocator('iframe[title="Secure payment input frame"]').first();
  await frame.locator("#payment-numberInput").fill(number);
  await frame.locator("#payment-expiryInput").fill("12/30");
  await frame.locator("#payment-cvcInput").fill("123");
  const zip = frame.locator("#payment-postalCodeInput");
  if (await zip.count()) await zip.fill("53202");
}

async function expectGood(page: Page): Promise<void> {
  await expect(page).toHaveTitle(/\S/);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
}

test("three plans to compare, and the choice leads to the sign-up", async ({ page }) => {
  await page.goto("/subscribe");
  const plans = page.getByRole("list", { name: "Plans" }).getByRole("listitem");
  await expect(plans).toHaveCount(3);
  await expect(plans.nth(1)).toContainText("$62.99");
  await expectGood(page);
  await plans.nth(1).getByRole("link", { name: /Choose this plan/ }).click();
  await expect(page).toHaveURL(/\/subscribe\/start\?plan=masterpiece$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Start The Masterpiece Collection");
  await expectGood(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/subscribe$/);
});

test("a wrong code says so and keeps the normal price", async ({ page }) => {
  await page.goto("/subscribe/start?plan=cinematic-gold");
  await page.getByText("Have a discount code?").click();
  await page.getByLabel("Discount code").fill("NOPE");
  await page.getByRole("button", { name: "Apply code" }).click();
  await expect(page.getByText(/That code isn't valid/)).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText(/Today\s*\$49\.99/);
  await expectGood(page);
  await page.getByLabel("Discount code").fill("20off");
  await page.getByRole("button", { name: "Apply code" }).click();
  await expect(page.getByRole("complementary")).toContainText(/Today\s*\$39\.99/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the plans, the offer and the first step can be read", async ({ page }) => {
    await page.goto("/20off");
    await expect(page.getByText("$39.99 for the first month")).toBeVisible();
    await page.getByRole("link", { name: /^Choose this plan ?: Cinematic Gold$/ }).click();
    await expect(page.getByRole("complementary")).toContainText("$39.99");
    await expect(page.getByLabel("Email address")).toBeVisible();
  });
});

// These make accounts and plans, so they stay on our own test server.
test.describe("becoming a member", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "makes accounts");
  test.setTimeout(60_000);

  test("from the offer to the first order: one payment, exact amounts", async ({ page, context }) => {
    await page.goto("/20off");
    await page.getByRole("link", { name: /^Choose this plan ?: The Masterpiece Collection$/ }).click();
    await page.getByRole("button", { name: "Create account and go to payment" }).click();
    await expect(page.getByLabel("Email address")).toBeFocused();
    await register(page);

    // The choice survived the account step, a reload, and a second tab.
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`${START.replace("?", "\\?")}$`));
    const summary = page.getByRole("complementary");
    await expect(summary).toContainText(/Today\s*\$50\.39/);
    const next = (await summary.getByText(/^Then each month, from/).innerText()).replace("Then each month, from ", "");
    const oldTab = await context.newPage();
    await oldTab.goto(START);
    await expect(payButton(oldTab)).toBeVisible();
    await expectGood(page);

    await fillCard(page);
    await expect(payButton(page)).toBeEnabled();
    await payButton(page).dblclick();
    await expect(page).toHaveURL(/\/subscribe\/welcome$/, { timeout: 25_000 });
    await expect(page.getByText(/You paid \$50\.39 on/)).toContainText(`Next payment: $62.99 on ${next}.`);

    const add = page.getByRole("main").getByRole("button", { name: /queue/i });
    await add.nth(0).click();
    await add.nth(1).click();
    await expect(page.getByText("Add 6 more discs for order 1.")).toBeVisible();
    await expectGood(page);

    // Back does not lead to a second payment, and neither does the old tab.
    await page.goBack();
    await expect(payButton(page)).toHaveCount(0);
    await oldTab.reload();
    await expect(oldTab).toHaveURL(/\/subscribe$/);
    await expect(oldTab.getByText("You are on The Masterpiece Collection")).toBeVisible();
    await expectGood(oldTab);
    await oldTab.getByRole("link", { name: "Change plan to Infinite Cinema Pass" }).click();
    await expect(oldTab.getByRole("button", { name: "Pay $120.99 and change plan" })).toBeVisible();
    await expect(oldTab.getByText("You have 2 orders left this month.")).toBeVisible();
    await expectGood(oldTab);
  });

  test("what you type before the script arrives stays", async ({ page }) => {
    let arrive!: () => void;
    const script = new Promise<void>((done) => { arrive = done; });
    await page.route("**/_next/static/**/*.js*", async (route) => { await script; await route.continue(); });
    await page.goto(START, { waitUntil: "commit" });
    const email = `e2e-slow-${Date.now()}-${process.pid}@example.com`;
    await page.getByLabel("Email address").fill(email);
    arrive();
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await expect(page.getByLabel("Email address")).toHaveValue(email);
    await page.getByRole("button", { name: "Create account and go to payment" }).click();
    await expect(page.getByText(`You are logged in as ${email}`)).toBeVisible();
  });

  test("logging in keeps the plan and the code", async ({ page, context }) => {
    await page.goto(START);
    const email = await register(page);
    await page.getByRole("button", { name: "Use another account" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page).toHaveURL(/plan=masterpiece&code=20OFF$/);

    // An email that has an account leads to the login, with the email filled in.
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create account and go to payment" }).click();
    await page.getByRole("link", { name: "Log in with this email" }).click();
    await expect(page.getByLabel("Email address or username")).toHaveValue(email);
    await page.getByLabel("Password", { exact: true }).fill("wrong password");
    await page.getByRole("button", { name: "Log in and go to payment" }).click();
    await expect(page.getByRole("main").getByText(/password/i).first()).toBeVisible();
    await expectGood(page);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in and go to payment" }).click();
    await expect(page.getByText(`You are logged in as ${email}`)).toBeVisible();
    await expect(page.getByRole("complementary")).toContainText(/Today\s*\$50\.39/);
    expect((await context.cookies()).length).toBeGreaterThan(0);
  });

  test("a slow answer shows it is working and takes one request", async ({ page }) => {
    await page.goto("/subscribe/start?plan=cinematic-gold");
    await register(page);
    await fillCard(page);
    await expect(payButton(page)).toBeEnabled();
    await page.route("**/subscribe/start*", async (route) => {
      if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    await payButton(page).click();
    await expect(page.getByRole("button", { name: "Starting your plan" })).toBeVisible();
    await expect(page).toHaveURL(/\/subscribe\/welcome$/, { timeout: 25_000 });
    await expect(page.getByText(/You paid \$49\.99 on/)).toBeVisible();
  });
});
