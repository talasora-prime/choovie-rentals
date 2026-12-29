// Every page of the site, for the accessibility checks. A page.tsx that is missing here fails "every page is in the table".
import type { Page } from "@playwright/test";

/** The tests have their own members, so nobody's changes by hand get in the way. */
export const E2E = "e2e-";

export type Entry = {
  /** The folder in src/app, as Next writes it. */
  route: string;
  /** The address to open. */
  path: string;
  /** Log in as a member in this state, from scripts/dev/account-states.ts. */
  as?: string;
  /** What is on the screen, when it is not the page as it arrives. */
  state?: string;
  /** Brings the page into that state. */
  act?: (page: Page) => Promise<unknown>;
  only?: "phone" | "desktop";
  status?: 404;
};

const main = (page: Page) => page.getByRole("main");
const press = (name: string | RegExp) => (page: Page) => main(page).getByRole("button", { name }).first().click();
const submit = (name: string | RegExp) => async (page: Page) => {
  await press(name)(page);
  await main(page).locator('[aria-invalid="true"], [role="alert"]').first().waitFor();
};
const link = (name: string | RegExp) => async (page: Page) => {
  const from = page.url();
  await main(page).getByRole("link", { name }).first().click();
  await page.waitForURL((url) => url.href !== from);
  await main(page).getByRole("heading", { level: 1 }).first().waitFor();
};
const search = (words: string) => async (page: Page) => {
  await page.getByRole("banner").getByRole("link", { name: "Search" }).click();
  await page.getByRole("combobox", { name: "Search movies and shows" }).fill(words);
  await page.locator("dialog[open]").getByText(/See all results|No titles match/).waitFor();
};
const toast = async (page: Page) => {
  await main(page).getByRole("button", { name: /^Remove / }).first().click();
  await page.getByRole("button", { name: "Undo" }).waitFor();
};
const steps = (...all: ((page: Page) => Promise<unknown>)[]) => async (page: Page) => { for (const step of all) await step(page); };

const MOVIES = "/product-type/movies";
const start = "/subscribe/start?plan=cinematic-gold";

export const ENTRIES: Entry[] = [
  // Shop window
  { route: "/", path: "/" },
  { route: "/", path: "/", state: "search with results", act: search("the") },
  { route: "/", path: "/", state: "search without results", act: search("qqqqzzzz") },
  { route: "/", path: "/", state: "menu open", only: "phone", act: (page) => page.getByRole("banner").getByRole("link", { name: "Menu" }).click() },
  { route: "/product-type/movies", path: MOVIES },
  { route: "/product-type/movies", path: `${MOVIES}?view=list&format=4k&decade=1980,1990`, state: "list with filters" },
  { route: "/product-type/movies", path: `${MOVIES}?format=3d&genre=Horror&rating=G`, state: "nothing matches" },
  { route: "/product-type/movies", path: MOVIES, state: "filter sheet open", only: "phone", act: (page) => page.getByRole("link", { name: "Filters" }).click() },
  { route: "/product-type/tv-shows", path: "/product-type/tv-shows" },
  { route: "/product-type/coming-soon", path: "/product-type/coming-soon" },
  { route: "/search", path: "/search?s=the" },
  { route: "/search", path: "/search?s=qqqqzzzz", state: "nothing found" },
  { route: "/product/[slug]", path: "/product/interstellar" },
  { route: "/product/[slug]", path: "/product/interstellar", state: "trailer open", act: press("Trailer") },
  { route: "/product/[slug]", path: "/product/interstellar", state: "large poster open", act: press(/show it large/) },
  { route: "/product/[slug]", path: "/product/fallout-s2-d1", state: "disc of a show" },
  { route: "/product/[slug]", path: "/product/no-such-title", state: "not found", status: 404 },
  { route: "/faq", path: "/faq" },
  { route: "/faq", path: "/faq#how-long-can-i-keep-my-rentals", state: "answer open" },
  { route: "/faq", path: "/faq?q=qqqqzzzz", state: "no answer" },
  { route: "/faq", path: "/faq", state: "form with errors", act: submit("Send question") },
  { route: "/privacy-policy", path: "/privacy-policy" },
  { route: "/terms-and-conditions", path: "/terms-and-conditions" },
  // Plans and sign-up
  { route: "/subscribe", path: "/subscribe" },
  { route: "/subscribe", path: "/subscribe", as: "waiting", state: "member" },
  { route: "/20off", path: "/20off" },
  { route: "/subscribe/start", path: start },
  { route: "/subscribe/start", path: start, state: "form with errors", act: submit("Create account and go to payment") },
  { route: "/subscribe/start", path: `${start}&code=NOPE`, state: "wrong code" },
  { route: "/subscribe/start", path: `${start}&code=20OFF`, as: "no-plan", state: "payment" },
  { route: "/subscribe/change", path: "/subscribe/change?plan=infinite", as: "waiting" },
  { route: "/subscribe/welcome", path: "/subscribe/welcome", as: "filling" },
  // Queue, order, checkout
  { route: "/movie-que", path: "/movie-que", state: "visitor" },
  { route: "/movie-que", path: "/movie-que", as: "no-orders", state: "empty" },
  { route: "/movie-que", path: "/movie-que", as: "ready-1", state: "full" },
  { route: "/movie-que", path: "/movie-que", as: "overdue", state: "paused by a late return" },
  { route: "/movie-que", path: "/movie-que", as: "month-used", state: "no orders left" },
  { route: "/movie-que", path: "/movie-que", as: "ready-1", state: "move sheet open", act: press(/^Move .*number 2 of/) },
  { route: "/movie-que", path: "/movie-que", as: "infinite", state: "message with Undo", act: toast },
  { route: "/movie-que", path: "/movie-que", as: "ready-1", state: "format dialog open", act: async (page) => { await press(/Change format of/)(page); await page.getByRole("dialog").getByRole("button", { name: /^Choose/ }).first().waitFor(); } },
  { route: "/cart", path: "/cart", as: "no-plan", state: "empty" },
  { route: "/cart", path: "/cart", as: "filling", state: "part of an order", act: async (page) => {
    const fill = main(page).getByRole("button", { name: /^Add \d+ from your queue$/ });
    await main(page).getByRole("heading", { level: 1 }).waitFor();
    if (await fill.count()) await fill.click();
    await main(page).getByRole("list", { name: /^Discs in order/ }).waitFor();
  } },
  { route: "/checkout", path: "/checkout", as: "no-orders", state: "no discs yet" },
  // Account
  { route: "/my-account", path: "/my-account", state: "log in" },
  { route: "/my-account", path: "/my-account", state: "log in with errors", act: submit("Log in") },
  { route: "/my-account/register", path: "/my-account/register" },
  { route: "/my-account/register", path: "/my-account/register", state: "form with errors", act: submit("Create account") },
  { route: "/my-account/lost-password", path: "/my-account/lost-password" },
  { route: "/my-account/reset", path: "/my-account/reset?token=old" },
  ...["no-plan", "filling", "waiting", "asked", "shipped", "delivered", "remind", "overdue", "label-fee", "purchased", "returning", "old-policy", "paused", "ending", "unpaid", "infinite", "long-names"].map((as) => ({ route: "/my-account", path: "/my-account", as, state: as })),
  { route: "/my-account", path: "/my-account", as: "waiting", state: "ship order 1 alone", act: press("Ask us to ship order 1 alone") },
  { route: "/my-account", path: "/my-account", as: "unpaid", state: "pay dialog open", act: press("Pay now") },
  { route: "/my-account/orders", path: "/my-account/orders", as: "no-plan", state: "empty" },
  { route: "/my-account/orders", path: "/my-account/orders", as: "delivered" },
  { route: "/my-account/orders", path: "/my-account/orders", as: "delivered", state: "past box open", act: (page) => main(page).locator("summary").first().click() },
  { route: "/my-account/orders", path: "/my-account/orders", as: "delivered", state: "damage form with errors", act: steps(press("Report a damaged disc"), async (page) => { await page.getByRole("dialog").getByRole("button", { name: "Report damage" }).click(); await page.getByRole("dialog").getByRole("alert").waitFor(); }) },
  { route: "/my-account/orders", path: "/my-account/orders", as: "long-names", state: "long names" },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "no-plan", state: "no plan" },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "waiting" },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "waiting", state: "cancel dialog open", act: press("Cancel plan") },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "waiting", state: "pause dialog with an order that waits", act: press("Pause plan") },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "paused-over", state: "paused", act: press("Resume plan") },
  { route: "/my-account/subscriptions", path: "/my-account/subscriptions", as: "long-names", state: "payments and fees" },
  { route: "/my-account/addresses", path: "/my-account/addresses", as: "no-plan", state: "empty" },
  { route: "/my-account/addresses", path: "/my-account/addresses", as: "ready-1" },
  { route: "/my-account/addresses/shipping", path: "/my-account/addresses/shipping", as: "no-plan", state: "form with errors", act: submit("Save address") },
  { route: "/my-account/addresses/billing", path: "/my-account/addresses/billing", as: "ready-1" },
  { route: "/my-account/payment-methods", path: "/my-account/payment-methods", as: "no-plan", state: "empty" },
  { route: "/my-account/payment-methods", path: "/my-account/payment-methods", as: "unpaid", state: "expired card" },
  { route: "/my-account/payment-methods", path: "/my-account/payment-methods", as: "ready-1", state: "remove dialog open", act: press("Remove") },
  { route: "/my-account/payment-methods/add", path: "/my-account/payment-methods/add", as: "ready-1" },
  { route: "/my-account/account-details", path: "/my-account/account-details", as: "long-names" },
  { route: "/my-account/account-details", path: "/my-account/account-details", as: "waiting", state: "password with errors", act: submit("Change password") },
  { route: "/my-account/account-details", path: "/my-account/account-details", as: "waiting", state: "log out everywhere dialog open", act: press("Log out on all devices") },
  { route: "/my-account/confirm-email", path: "/my-account/confirm-email?token=old", state: "old link" },
  { route: "/my-account/log-out", path: "/my-account/log-out", as: "waiting" },
  // Staff
  { route: "/staff", path: "/staff", as: "staff" },
  { route: "/staff", path: "/staff", as: "staff", state: "days with orders open", act: (page) => main(page).locator("summary").first().click() },
  { route: "/staff", path: "/staff", as: "staff", state: "menu folded", only: "desktop", act: steps(press("Fold the menu"), async (page) => {
    await main(page).getByRole("link", { name: /^Orders/ }).first().hover();
    await page.getByText(/^Orders, \d+ open$/).waitFor();
  }) },
  { route: "/staff", path: "/staff", as: "staff", state: "menu open", only: "phone", act: steps(press("Menu"), async (page) => { await page.getByRole("dialog", { name: "Menu" }).waitFor(); }) },
  { route: "/staff", path: "/staff", as: "staff", state: "find a box open", only: "phone", act: steps(async (page) => { await main(page).getByRole("link", { name: "Find a box" }).click(); }, async (page) => { await page.getByRole("dialog", { name: "Find a box" }).waitFor(); }) },
  { route: "/staff/orders", path: "/staff/orders", as: "staff" },
  { route: "/staff/orders", path: "/staff/orders?view=overdue", as: "staff", state: "overdue" },
  { route: "/staff/orders", path: "/staff/orders?q=qqqqzzzz", as: "staff", state: "nothing found" },
  { route: "/staff/orders/slips", path: "/staff/orders/slips", as: "staff" },
  { route: "/staff/boxes/[number]", path: `/staff/orders?view=ready&q=${E2E}box-ready`, as: "staff", state: "to pack", act: link(/^\d+$/) },
  { route: "/staff/boxes/[number]", path: `/staff/orders?view=packed&q=${E2E}packed`, as: "staff", state: "to ship", act: link(/^\d+$/) },
  { route: "/staff/boxes/[number]", path: `/staff/orders?view=waiting&q=${E2E}waiting`, as: "staff", state: "waiting, second question", act: steps(link(/^\d+$/), async (page) => {
    const why = main(page).getByLabel("How did they ask?");
    if (await why.count()) await why.fill("Email");
  }, press("Ship this order alone")) },
  { route: "/staff/boxes/[number]", path: `/staff/orders?view=out&q=${E2E}delivered`, as: "staff", state: "with the member", act: link(/^\d+$/) },
  { route: "/staff/boxes/[number]", path: `/staff/orders?view=returning&q=${E2E}returning`, as: "staff", state: "coming back", act: link(/^\d+$/) },
  { route: "/staff/boxes/[number]/slip", path: `/staff/orders?view=ready&q=${E2E}box-ready`, as: "staff", act: steps(link(/^\d+$/), link("Packing slip")) },
  { route: "/staff/check-in", path: "/staff/check-in", as: "staff" },
  { route: "/staff/check-in", path: "/staff/check-in", as: "staff", state: "code refused", act: async (page) => {
    await page.getByLabel("Scan a disc code").fill("CH-NOPE");
    await page.keyboard.press("Enter");
    await main(page).getByText(/^Not accepted/).waitFor();
  } },
  { route: "/staff/fees", path: "/staff/fees", as: "staff" },
  { route: "/staff/fees", path: "/staff/fees?view=all", as: "staff", state: "all" },
  { route: "/staff/find", path: "/staff/find?code=qqqqzzzz", as: "staff" },
  { route: "/styleguide", path: "/styleguide" },
];

/** Pages that the member's journey at the end of accessibility.spec.ts reaches, because their address is made on the way. */
export const JOURNEY = ["/checkout/placed/[id]"];

/** Staff pages that e2e/staff-catalog.spec.ts opens and checks with the same rules. */
export const STAFF_CATALOG = [
  "/staff/titles", "/staff/titles/new", "/staff/titles/[slug]", "/staff/titles/[slug]/edit", "/staff/titles/[slug]/labels", "/staff/members", "/staff/members/[id]",
  "/staff/codes", "/staff/codes/[code]", "/staff/emails", "/staff/emails/[id]", "/staff/jobs", "/staff/log", "/staff/my-login", "/staff/team", "/my-account/staff-code",
];
