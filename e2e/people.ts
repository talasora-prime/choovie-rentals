// What members and staff do in the journey tests, by roles and visible words. Each step checks what the person sees afterwards.
import { type Locator, type Page } from "@playwright/test";
import { expect } from "./helpers";

export const PASSWORD = "a long test password";

/** example.com takes no mail, so nothing can ever reach a person. */
export const address = (name: string) => `${name}@example.com`;

const PLANS = {
  "Cinematic Gold": { price: "$49.99", first: "$39.99", atATime: 6 },
  "The Masterpiece Collection": { price: "$62.99", first: "$50.39", atATime: 8 },
  "Infinite Cinema Pass": { price: "$120.99", first: "$96.79", atATime: 8 },
} as const;
export type PlanName = keyof typeof PLANS;
export const planOf = (name: PlanName) => PLANS[name];

export async function searchFor(page: Page, words: string, title: string): Promise<void> {
  await page.getByRole("link", { name: "Search", exact: true }).click();
  const field = page.getByRole("combobox", { name: "Search movies and shows" });
  await field.fill(words);
  await page.getByRole("option", { name: title }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

/** Choose a plan on /subscribe and make the account. Ends at the payment. */
export async function signUpFor(page: Page, plan: PlanName, email: string): Promise<void> {
  await page.goto("/subscribe");
  await page.getByRole("list", { name: "Plans" }).getByRole("link", { name: new RegExp(`^Choose this plan ?: ${plan}$`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Start ${plan}` })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account and go to payment" }).click();
  await expect(page.getByText(`You are logged in as ${email}`)).toBeVisible();
}

export async function useCode(page: Page, code: string): Promise<void> {
  await page.getByText("Have a discount code?").click();
  await page.getByLabel("Discount code").fill(code);
  await page.getByRole("button", { name: "Apply code" }).click();
}

export async function pay(page: Page, amount: string): Promise<void> {
  await page.getByRole("button", { name: `Pay ${amount} and start` }).click();
  await expect(welcome(page)).toBeVisible({ timeout: 20_000 });
}

/** Pays with a Stripe test card until `answer` shows. When the line to Stripe drops, the page says so and a person presses again. */
export async function payByCard(page: Page, amount: string, number: string, answer: Locator): Promise<void> {
  const card = page.frameLocator('iframe[title="Secure payment input frame"]').first();
  await card.getByLabel("Card number").fill(number);
  await card.getByLabel(/^Expir/).fill("12 / 34");
  await card.getByLabel("Security code").fill("123");
  const zip = card.getByLabel("ZIP code");
  if (await zip.isVisible()) await zip.fill("53202");
  const dropped = page.getByRole("alert").filter({ hasText: "issues connecting to our payments provider" });
  for (let tries = 0; tries < 3; tries += 1) {
    // Stripe's own error line closes slowly and moves the button away under a fast click.
    await expect(async () => {
      await page.getByRole("button", { name: `Pay ${amount} and start` }).click();
      await expect(page.getByRole("button", { name: "Starting your plan" })).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 20_000 });
    await expect(answer.or(dropped).first()).toBeVisible({ timeout: 30_000 });
    if (await answer.isVisible()) return;
  }
  await expect(answer).toBeVisible();
}

/** The page of Stripe's test bank, and its yes. */
const bankButton = (page: Page, name: "Complete" | "Fail") => page.frameLocator('iframe[src*="three-ds-2-challenge"]').frameLocator("#challengeFrame").getByRole("button", { name });
export const bankAsks = (page: Page) => bankButton(page, "Complete");

/** The buttons are there a moment before they work. */
export async function answerBank(page: Page, answer: "Complete" | "Fail"): Promise<void> {
  await expect(async () => {
    await bankButton(page, answer).press("Enter", { timeout: 2_000 }); // Clicks miss this frame in a frame on an emulated phone.
    await expect(bankButton(page, answer)).toBeHidden({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** The page after paying. */
export const welcome = (page: Page) => page.getByRole("heading", { level: 1, name: "Welcome. Now fill order 1" });

export async function cancelPlan(page: Page, plan: PlanName): Promise<void> {
  await page.goto("/my-account/subscriptions");
  await page.getByRole("button", { name: "Cancel plan" }).click();
  await page.getByRole("dialog", { name: `Cancel ${plan}?` }).getByRole("button", { name: "Cancel plan" }).click();
  await expect(page.getByRole("button", { name: "Keep my plan" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

export async function join(page: Page, plan: PlanName, email: string): Promise<void> {
  await signUpFor(page, plan, email);
  await pay(page, planOf(plan).price);
}

/** Puts `count` discs into the queue from the posters on this page. Gives back their names. */
export async function addDiscs(page: Page, count: number): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const button = page.getByRole("main").getByRole("button", { name: /^Add .+ to your queue$/ }).first();
    const name = /^Add (.+) to your queue$/.exec((await button.getAttribute("aria-label"))!)![1]!;
    await button.click();
    await expect(page.getByRole("main").getByRole("button", { name: new RegExp(`${escape(name)} (is in|from) your queue`) }).first()).toBeEnabled();
    names.push(name);
  }
  return names;
}

export async function logIn(page: Page, who: string, password = PASSWORD, to = "/my-account"): Promise<void> {
  await page.goto(`/my-account?next=${encodeURIComponent(to)}`);
  await page.getByLabel("Email or username").fill(who);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((url) => url.pathname === to && !url.search);
}

const queueRows = (page: Page) => page.getByRole("list", { name: "Your queue, first disc first" }).getByRole("button", { name: /^Move .+, number \d+ of/ });

/** The names in the queue, first disc first. Ask with expect.poll: the list arrives after the page. */
export async function queueOf(page: Page): Promise<string[]> {
  const labels = await queueRows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
  return labels.map((label) => /^Move (.+), number/.exec(label)![1]!);
}

const ADDRESS = { "Full name": "Test Member", "Street address": "1 Test Street", City: "Milwaukee", "ZIP code": "53202" };

/** From the queue to "Order N is placed". */
export async function placeOrder(page: Page, slot: 1 | 2): Promise<void> {
  await openCheckout(page, slot);
  await finishCheckout(page, slot);
  await expect(page.getByRole("heading", { level: 1, name: `Order ${slot} is placed` })).toBeVisible();
}

export async function openCheckout(page: Page, slot: 1 | 2): Promise<void> {
  await page.goto("/movie-que");
  await page.getByRole("button", { name: new RegExp(`^Place order ${slot} with these`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
}

export async function finishCheckout(page: Page, slot: 1 | 2): Promise<void> {
  // The second time the address is already there.
  if (!(await page.getByLabel("Street address").inputValue())) {
    for (const [label, value] of Object.entries(ADDRESS)) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByLabel("State", { exact: true }).selectOption("WI");
  }
  await page.getByRole("checkbox", { name: /^I accept the terms/ }).check();
  await page.getByRole("button", { name: `Place order ${slot}` }).click();
}

/** Both orders of a box, from an account that just paid. Gives back the box number. */
export async function fillBox(page: Page, atATime: number): Promise<number> {
  await addDiscs(page, atATime * 2);
  await placeOrder(page, 1);
  await placeOrder(page, 2);
  return boxNumber(page);
}

export async function boxNumber(page: Page): Promise<number> {
  await page.goto("/my-account/orders");
  return Number(/Box (\d+)/.exec(await page.getByRole("main").getByText(/^Box \d+, \d+ discs/).first().innerText())![1]);
}

const DISC_CODE = /CH-[0-9A-Z]{5}/;

/** The codes on the staff page of a box. */
export async function codesOf(staff: Page, box: number): Promise<string[]> {
  await staff.goto(`/staff/boxes/${box}`);
  const discs = staff.getByRole("main").getByRole("listitem").filter({ hasText: DISC_CODE });
  await expect(discs.first()).toBeVisible();
  const rows = await discs.allInnerTexts();
  return rows.map((row) => DISC_CODE.exec(row)![0]);
}

/** Like the scanner: the code, then Enter. */
export async function scan(staff: Page, code: string, answer: string | RegExp): Promise<void> {
  const field = staff.getByRole("textbox", { name: "Scan a disc code" });
  await field.fill(code);
  await field.press("Enter");
  await expect(staff.getByRole("status").filter({ hasText: answer }).first()).toBeVisible();
}

export async function packBox(staff: Page, box: number): Promise<string[]> {
  const codes = await codesOf(staff, box);
  for (const [index, code] of codes.entries()) {
    if (index < codes.length - 1) await scan(staff, code, `packed, ${index + 1} of ${codes.length}.`);
    else {
      await staff.getByRole("textbox", { name: "Scan a disc code" }).fill(code);
      await staff.getByRole("textbox", { name: "Scan a disc code" }).press("Enter");
    }
  }
  await expect(staff.getByRole("heading", { name: "Ship", exact: true })).toBeVisible();
  return codes;
}

export async function shipBox(staff: Page, tracking: string): Promise<void> {
  await staff.getByLabel("USPS tracking number").fill(tracking);
  await staff.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(staff.getByRole("heading", { name: "On its way to the member" })).toBeVisible();
}

export async function markDelivered(staff: Page): Promise<void> {
  await staff.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(staff.getByRole("heading", { name: "On its way to the member" })).toHaveCount(0);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
