// The account from the first visit to logging out. Makes its own members, so it only runs against a build of our own.
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./helpers";

test.skip(Boolean(process.env.E2E_BASE_URL), "makes accounts, so not on a server that is in use");

// Firefox runs its windows in the background here and logs that it left out the animation between two pages.
test.use({ allowErrors: [/Skipped ViewTransition due to document being hidden/] });

const PASSWORD = "shelf-and-box-7";
const field = (page: Page, name: string) => page.getByRole("main").getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("main").getByRole("button", { name, exact: true });

async function register(page: Page, next = "", name = "Ada Lindqvist") {
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto(`/my-account/register${next && `?next=${encodeURIComponent(next)}`}`);
  await field(page, "Your name (optional)").fill(name);
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(PASSWORD);
  await button(page, "Create account").click();
  return email;
}

async function logIn(page: Page, email: string, password = PASSWORD) {
  await field(page, "Email or username").fill(email);
  await field(page, "Password").fill(password);
  await button(page, "Log in").click();
}

for (const path of ["/my-account", "/my-account/register", "/my-account/lost-password", "/my-account/reset?token=old"]) {
  test(`${path} works for a visitor`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
  });
}

test("every page of a new member works, also with a very long name", async ({ page }) => {
  await register(page, "", "Maximiliana Konstantinopolsky-Featherstonehaugh von Hohenzollern");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  const tabs = page.getByRole("navigation", { name: /account/i }).getByRole("link");
  const paths = await tabs.evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(paths).toHaveLength(6);
  await page.waitForLoadState("networkidle");
  for (const path of [...paths, "/my-account/addresses/shipping", "/my-account/addresses/billing", "/my-account/log-out"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expectNoSidewaysScroll(page);
    await expectAccessible(page, "main");
  }
});

test("a wrong password keeps the email and says so", async ({ page }) => {
  await page.goto("/my-account");
  await logIn(page, `nobody-${randomUUID()}@example.com`, "not the one");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("don't match");
  await expect(field(page, "Email or username")).toHaveValue(/^nobody-/);
  await expectAccessible(page, "main");
});

test("log out, and back in to the page that was asked for", async ({ page }) => {
  const email = await register(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  // The old link of the first site asks first: a link alone never logs anybody out.
  await page.goto("/my-account/customer-logout/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log out?");
  await button(page, "Log out").last().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await page.goto("/my-account/edit-account/");
  await logIn(page, email);
  await page.waitForURL("**/my-account/account-details");
});

test("a cookie copied before logging out is worth nothing afterwards, and the other device stays in", async ({ page, browser }) => {
  const email = await register(page, "/my-account/account-details");
  await page.waitForURL("**/account-details");
  const at = (path: string) => new URL(path, page.url()).href;
  const other = await (await browser.newContext()).newPage();
  await other.goto(at("/my-account"));
  await logIn(other, email);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  const thief = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage();
  await thief.goto(at("/my-account/account-details"));
  await expect(thief.getByRole("heading", { level: 1 })).toHaveText("Account details");

  await page.goto("/my-account/log-out");
  await button(page, "Log out").last().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");

  // The thief's page is still open: saving there must change nothing.
  await field(thief, "Your name").fill("Mallory");
  await button(thief, "Save name").click();
  await expect(thief.getByRole("main").getByRole("alert")).toContainText("You are logged out");
  expect(await (await thief.request.get(at("/api/queue"))).json()).toMatchObject({ signedIn: false, ids: [] });
  await thief.goto(at("/my-account/orders"));
  await expect(thief).toHaveURL(/\/my-account\?next=/);
  await other.goto(at("/my-account/account-details"));
  await expect(field(other, "Your name")).toHaveValue("Ada Lindqvist");
  await thief.context().close();
  await other.context().close();
});

test("log out on all devices asks first, then logs out here and there", async ({ page, browser }) => {
  const email = await register(page, "/my-account/account-details");
  await page.waitForURL("**/account-details");
  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL("/my-account", page.url()).href);
  await logIn(other, email);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  await button(page, "Log out on all devices").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("also here");
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Not now" }).click();
  await expect(dialog).toBeHidden();
  await button(page, "Log out on all devices").click();
  await dialog.getByRole("button", { name: "Log out on all devices" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await other.goto(new URL("/my-account/orders", page.url()).href);
  await expect(other).toHaveURL(/\/my-account\?next=/);
  await logIn(page, email);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  await other.context().close();
});

test("a link to our login never leads to another site", async ({ page }) => {
  const email = await register(page, "https://example.org/");
  await page.waitForURL("**/my-account");
  await page.context().clearCookies();
  await page.goto("/my-account?next=//example.org/%5Cx");
  await logIn(page, email);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  expect(new URL(page.url()).pathname).toBe("/my-account");
});

test("an address: every mistake at its field, then saved", async ({ page }) => {
  await register(page, "/my-account/addresses/shipping");
  await page.waitForURL("**/addresses/shipping");
  await button(page, "Save address").click();
  await expect(field(page, "Street address")).toBeFocused();
  await field(page, "Street address").fill("2240 N Farwell Ave");
  await field(page, "City").fill("Milwaukee");
  await field(page, "State").selectOption("WI");
  await field(page, "ZIP code").fill("532");
  await button(page, "Save address").click();
  await expect(field(page, "ZIP code")).toBeFocused();
  await expect(field(page, "City")).toHaveValue("Milwaukee");
  await field(page, "ZIP code").fill("53202");
  await button(page, "Save address").click();
  await page.waitForURL("**/addresses?saved=1");
  await button(page, "Use my shipping address").click();
  await expect(page.getByRole("main").getByText("Milwaukee, WI 53202")).toHaveCount(2);
});

test("a new password logs out the other devices", async ({ page, browser }) => {
  const email = await register(page, "/my-account/account-details");
  await page.waitForURL("**/account-details");
  const other = await (await browser.newContext()).newPage();
  await other.goto(new URL("/my-account", page.url()).href);
  await logIn(other, email);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("No plan yet");
  await field(page, "Current password").fill(PASSWORD);
  await field(page, "New password").fill("another-long-one");
  await button(page, "Change password").click();
  await expect(page.getByRole("status").getByText(/Password changed/)).toBeVisible();
  await expect(field(page, "New password")).toHaveValue("");
  await page.getByRole("navigation", { name: "My Account" }).getByRole("link", { name: "Orders" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Orders and returns");
  await other.goto(new URL("/my-account/orders", page.url()).href);
  await expect(other).toHaveURL(/\/my-account\?next=/);
  await other.context().close();
});
