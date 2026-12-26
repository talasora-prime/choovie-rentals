// The journey on a site that is in use. It leaves one member behind, named e2e-<run>@example.com, with a cancelled plan.
//
//   E2E_LIVE=1 E2E_BASE_URL=https://choovie.talasoraprime.com npm run e2e -- --project=live-desktop      (or live-phone)
//
// With E2E_STAFF_FILE, a file as make-staff writes it (email, then password), it also orders a box and brings it back as staff,
// so that every disc is on its shelf again. Without it nothing is ordered: members can't undo an order, and the discs would stay reserved.
// What needs another day or changes the stock by hand is in journey.spec.ts, which only runs on this machine.
import { readFile } from "node:fs/promises";
import { expect, look, test } from "./helpers";
import { addDiscs, address, boxNumber, cancelPlan, logIn, markDelivered, openCheckout, packBox, payByCard, pay, placeOrder, planOf, queueOf, scan, searchFor, shipBox, signUpFor, useCode, welcome, type PlanName } from "./people";

const LIVE = process.env.E2E_LIVE === "1";
const STAFF_FILE = process.env.E2E_STAFF_FILE;

test.skip(!LIVE, "Makes a member on the site. Set E2E_LIVE=1 to allow that.");

test("a test member, and with a staff login one whole box", async ({ page, browser, baseURL }) => {
  const plan: PlanName = "Cinematic Gold";
  const { first, atATime } = planOf(plan);
  const main = page.getByRole("main");
  const email = address(`e2e-${new Date().toISOString().slice(0, 16).replace(/\D/g, "")}-${Math.random().toString(36).slice(2, 6)}`);
  const digits = (count: number) => Array.from({ length: count }, () => Math.floor(Math.random() * 10)).join("");
  const tracking = `940010000000${digits(10)}`; // Two boxes can't have the same number.
  // Not from the first pages, and another page for each order: most discs have three copies, and visitors want the popular ones.
  let shelf = 3 + Math.floor(Math.random() * 8);
  const addFromTheBack = async () => {
    await page.goto(`/product-type/movies?page=${(shelf += 1)}`);
    await addDiscs(page, atATime);
  };
  let member = "";
  let box = "";

  try {
    await test.step("this is a preview, not the shop", async () => {
      expect(new URL(baseURL!).hostname, "never on the client's own site").not.toMatch(/(^|\.)choovierentals\.com$/);
      await page.goto("/");
      await expect(page.getByRole("contentinfo")).toContainText("Preview: no real orders or payments");
      const { payments } = await (await page.request.get("/api/health")).json();
      expect(payments, "payments are off, the log of the app says why").not.toBe("off");
    });

    // Read before anything is made, so a wrong path costs nothing.
    const [staffEmail, staffPassword] = STAFF_FILE ? (await readFile(STAFF_FILE, "utf8")).split("\n") : [];

    await test.step("search, sign up, pay with a test card", async () => {
      await searchFor(page, "godfather", "The Godfather");
      member = `${email}, plan NOT cancelled (it may have none)`;
      await signUpFor(page, plan, email);
      await useCode(page, "20OFF");
      await expect(page.getByText("Code 20OFF, 20% off")).toBeVisible();
      await look(page);
      const stripe = page.locator('iframe[title="Secure payment input frame"]').first();
      const button = page.getByRole("button", { name: `Pay ${first} and start` });
      await expect(button).toBeEnabled({ timeout: 20_000 });
      if (await stripe.count()) {
        await payByCard(page, first, "4242 4242 4242 4242", welcome(page));
      } else await pay(page, first);
      await expect(main).toContainText(`You paid ${first} on `);
      await look(page);
    });

    await test.step("cancel the plan: the paid month stays, no second payment", async () => {
      await cancelPlan(page, plan);
      member = `${email}, plan cancelled`;
    });

    await test.step("fill the queue and change its order", async () => {
      await addFromTheBack();
      await page.goto("/movie-que");
      await expect.poll(() => queueOf(page)).toHaveLength(atATime);
      const before = await queueOf(page);
      await page.getByRole("button", { name: `Move ${before.at(-1)!} to the top` }).click();
      await expect.poll(() => queueOf(page)).toEqual([before.at(-1), ...before.slice(0, -1)]);
      await look(page);
      await openCheckout(page, 1);
      await look(page);
    });

    if (!staffEmail || !staffPassword) return;
    // Logged in before the first order, so a wrong password costs no discs either.
    const context = await browser.newContext();
    const staff = await context.newPage();
    await test.step("staff log in", () => logIn(staff, staffEmail, staffPassword, "/staff"));

    let number = 0;
    await test.step("two orders make one box", async () => {
      box = "order 1 is placed, 6 discs are reserved";
      await placeOrder(page, 1);
      await expect(main).toContainText("Waiting for order 2");
      number = await boxNumber(page);
      box = `box ${number} is NOT back yet: finish or cancel it in /staff/boxes/${number}`;
      await addFromTheBack();
      await placeOrder(page, 2);
      await expect(main).toContainText("Box ready. Both orders are in.");
    });

    await test.step("staff pack and send it", async () => {
      await staff.goto(`/staff/boxes/${number}`);
      await scan(staff, "CH-ZZZZZ", "Not accepted: ");
      const codes = await packBox(staff, number);
      expect(codes).toHaveLength(atATime * 2);
      await shipBox(staff, tracking);
      await page.goto("/my-account/orders");
      await expect(main.getByRole("link", { name: /^9400/ })).toHaveAttribute("href", new RegExp(tracking));
      await markDelivered(staff);
      await page.goto("/my-account");
      // Boxes shipped before 1 January 2027 have no return date.
      await expect(page.getByRole("heading", { level: 1, name: /^(Return by .+|With you)$/ })).toBeVisible();
      await look(page);

      await staff.goto("/staff/check-in");
      for (const code of codes.slice(0, -1)) await scan(staff, code, new RegExp(`checked in\\. \\d+ still out in box ${number}`));
      await scan(staff, codes.at(-1)!, `Box ${number} is complete and closed.`);
      box = `box ${number}, closed, all ${codes.length} discs are back`;
    });

    await test.step("its emails are written and none was sent", async () => {
      await staff.goto(`/staff/emails?q=${encodeURIComponent(email)}`);
      const emails = staff.getByRole("table");
      await expect(emails.getByRole("link", { name: `Box ${number} is on its way` })).toBeVisible();
      await staff.goto(`/staff/emails?show=sent&q=${encodeURIComponent(email)}`);
      await expect(staff.getByRole("heading", { name: "No emails here" })).toBeVisible();
    });
    await context.close();
  } finally {
    // Also after a failure: whoever started this must know what is left.
    if (member.includes("NOT cancelled")) await cancelPlan(page, plan).then(() => (member = `${email}, plan cancelled`), () => undefined);
    if (member) console.log(`Left on ${baseURL}: member ${member}${box ? `; ${box}` : "; nothing ordered"}.`);
  }
});
