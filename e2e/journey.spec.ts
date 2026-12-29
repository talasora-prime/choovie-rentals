// The whole way of a rental, as members and staff see it. Found by roles and visible words only.
import {
  addDiscs, address, answerBank, bankAsks, boxNumber, codesOf, fillBox, finishCheckout, join, logIn, markDelivered, openCheckout, packBox, pay, payByCard, placeOrder, planOf, queueOf, scan, searchFor, shipBox, signUpFor, useCode, welcome,
} from "./people";
import { expectAccessible, expectNoSidewaysScroll, look } from "./helpers";
import { expect, test } from "./site";

const TRACKING = "9400 1000 0000 0000 0000 01";

test("one box, from the first search to the check-in", async ({ page, person, site, isMobile }) => {
  const plan = "Cinematic Gold";
  const { price, first, atATime } = planOf(plan);
  const main = page.getByRole("main");
  const staff = await person();
  let box = 0;
  let codes: string[] = [];

  await test.step("the visitor searches", async () => {
    await page.goto("/");
    await searchFor(page, "godfather", "The Godfather");
  });

  await test.step("and filters", async () => {
    await page.goto("/product-type/movies");
    const all = await main.getByRole("status").first().innerText();
    if (isMobile) await page.getByRole("link", { name: /^Filters/ }).click();
    await page.getByRole("checkbox", { name: /^4K UHD/ }).check();
    await expect(page).toHaveURL(/format=/);
    if (isMobile) await page.getByRole("button", { name: /^Show [\d,]+ mov/ }).click();
    await expect(main.getByRole("status").first()).not.toHaveText(all);
  });

  await test.step("chooses a plan, makes an account, pays with 20OFF", async () => {
    await signUpFor(page, plan, address("ada"));
    await useCode(page, "NOTACODE");
    await expect(page.getByLabel("Discount code")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Discount code").fill("20OFF");
    await page.getByRole("button", { name: "Apply code" }).click();
    await expect(page.getByText("Code 20OFF, 20% off")).toBeVisible();
    await expect(page.getByText("Preview: no real orders or payments").first()).toBeVisible();
    await look(page);
    await pay(page, first);
    await expect(main).toContainText(`You paid ${first} on January 5, 2027. Next payment: ${price} on February 5, 2027.`);
    await look(page);
  });

  await test.step("fills the queue, reorders, undoes", async () => {
    await addDiscs(page, atATime);
    await expect(page.getByText("You have enough discs for order 1.")).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(`^Movie Queue,? ${atATime} discs$`) })).toBeVisible();
    await page.getByRole("link", { name: "Open queue" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Movie Queue" })).toBeVisible();
    await expect.poll(() => queueOf(page)).toHaveLength(atATime);
    const before = await queueOf(page);

    const last = before.at(-1)!;
    await page.getByRole("button", { name: `Move ${last} to the top` }).click();
    const after = [last, ...before.slice(0, -1)];
    await expect.poll(() => queueOf(page)).toEqual(after);

    await page.getByRole("button", { name: `Remove ${after[1]}` }).click();
    await expect.poll(() => queueOf(page)).toHaveLength(atATime - 1);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => queueOf(page)).toEqual(after);
    // Saved, not only shown: the same after a reload.
    await expect(async () => {
      await page.reload();
      await expect.poll(() => queueOf(page), { timeout: 2_000 }).toEqual(after);
    }).toPass();
    await look(page);
  });

  await test.step("places order 1 and sees it wait for order 2", async () => {
    await openCheckout(page, 1);
    await look(page);
    await page.getByRole("link", { name: "Change discs" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Cart" })).toBeVisible();
    await look(page);
    await placeOrder(page, 1);
    await expect(main).toContainText("Waiting for order 2");
    await look(page);
    await page.goto("/my-account");
    await expect(page.getByRole("heading", { level: 1, name: "Waiting for order 2" })).toBeVisible();
    await look(page);
  });

  await test.step("places order 2 and sees one box, ready", async () => {
    await page.goto("/product-type/movies");
    await addDiscs(page, atATime);
    await placeOrder(page, 2);
    await expect(main).toContainText("Box ready. Both orders are in.");
    box = await boxNumber(page);
    await expect(main.getByRole("heading", { name: "Box ready" })).toHaveCount(1);
    await expect(main).toContainText(`Box ${box}, ${atATime * 2} discs`);
    await look(page);
  });

  await test.step("staff pack it by scanning, a wrong code is refused", async () => {
    const { email, password } = await site.makeStaff(address("staff"));
    await logIn(staff, email, password, "/staff");
    await expect(staff.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    await look(staff);
    await staff.goto("/staff/orders");
    await expect(staff.getByRole("table")).toBeVisible();
    await look(staff);
    await staff.getByRole("table").getByRole("link", { name: String(box), exact: true }).click();
    await expect(staff.getByRole("heading", { level: 1, name: `Box ${box}` })).toBeVisible();
    await scan(staff, "CH-ZZZZZ", "Not accepted: ");
    const [other] = await site.sql<{ code: string }[]>`
      select c.code from disc_copies c where c.status = 'available' and c.disc_id not in (select disc_id from rental_order_lines where disc_id is not null) limit 1`;
    await scan(staff, other!.code, /Not accepted: Wrong disc: .+ was not ordered in box/);
    await look(staff);
    codes = await packBox(staff, box);
    expect(codes).toHaveLength(atATime * 2);
    await page.reload();
    await expect(main.getByRole("heading", { name: "Packed" })).toBeVisible();
  });

  await test.step("and ship it: the member sees the tracking number", async () => {
    await shipBox(staff, TRACKING);
    await page.goto("/my-account/orders");
    await expect(main.getByRole("heading", { name: "Shipped" })).toBeVisible();
    await expect(main.getByRole("link", { name: /^9400/ })).toHaveAttribute("href", /tools\.usps\.com/);
  });

  await test.step("USPS delivers: the member sees the return date", async () => {
    await site.addDays(3);
    await logIn(staff, ...(await site.makeStaff(address("staff2")).then(({ email, password }) => [email, password] as const)), "/staff");
    await staff.goto(`/staff/boxes/${box}`);
    await markDelivered(staff);
    await logIn(page, address("ada"));
    await expect(page.getByRole("heading", { level: 1, name: "Return by January 29, 2027" })).toBeVisible();
    await look(page);
    await look(staff);
  });

  await test.step("staff check the discs in, one is damaged, the box closes", async () => {
    await site.addDays(10);
    await logIn(staff, ...(await site.makeStaff(address("staff3")).then(({ email, password }) => [email, password] as const)), "/staff");
    await staff.goto("/staff/check-in");
    await staff.getByRole("radio", { name: "Damaged" }).check();
    await scan(staff, codes[0]!, /checked in as damaged\..+Decide about the damage fee/);
    await look(staff);
    for (const code of codes.slice(1, -1)) await scan(staff, code, new RegExp(`checked in\\. \\d+ still out in box ${box}`));
    await scan(staff, codes.at(-1)!, `Box ${box} is complete and closed.`);
    await staff.goto("/staff/fees");
    await expect(staff.getByRole("table")).toContainText("Came back damaged");
    await look(staff);
    await staff.getByText("Waive this fee").click();
    await staff.getByLabel("Reason").fill("Scratched before it was sent");
    await staff.getByRole("button", { name: "Waive", exact: true }).click();
    await expect(staff.getByText("No fee waits for you")).toBeVisible();
  });

  await test.step("the next box opens with the new month", async () => {
    await logIn(page, address("ada"));
    await expect(page.getByRole("heading", { level: 1, name: "All orders used this month" })).toBeVisible();
    await expect(main).toContainText("New orders open on February 5, 2027.");
    await site.setClock(new Date("2027-02-05T17:00:00Z"));
    expect(await site.daily()).toMatchObject({ plansRenewed: 1, reminders: 0 });
    await logIn(page, address("ada"));
    await expect(page.getByRole("heading", { level: 1, name: `Order 1: 0 of ${atATime} discs` })).toBeVisible();
    await page.goto("/product-type/movies");
    await addDiscs(page, atATime);
    await placeOrder(page, 1);
    expect(await boxNumber(page)).not.toBe(box);
  });

  await test.step("staff read the emails that were held", async () => {
    await logIn(staff, ...(await site.makeStaff(address("staff4")).then(({ email, password }) => [email, password] as const)), "/staff");
    await site.daily();
    await staff.goto(`/staff/emails?show=held&q=${encodeURIComponent(address("ada"))}`);
    const emails = staff.getByRole("table");
    for (const subject of [`Your plan has started: ${plan}`, "Your discs are waiting for the second order", `We are preparing box ${box}`, `Box ${box} is on its way`, `Thank you, box ${box} is back`]) {
      await expect(emails.getByRole("link", { name: subject }).first()).toBeVisible();
    }
    await look(staff);
    await emails.getByRole("link", { name: `Box ${box} is on its way` }).click();
    await expect(staff.getByRole("link", { name: "Text only" })).toBeVisible();
    await look(staff);
    await staff.getByRole("link", { name: "Text only" }).click();
    await expect(staff.getByText(/USPS tracking number/).last()).toContainText(TRACKING.replaceAll(" ", ""));
    expect(await site.sql`select 1 from email_outbox where status in ('sent', 'queued')`).toHaveLength(0);
  });
});

test("the return rules on day 16, 22, 28 and 60", async ({ page, person, site }) => {
  const staff = await person();
  const { atATime } = planOf("Cinematic Gold");
  const state = (name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await join(page, "Cinematic Gold", address("lena"));
  const box = await fillBox(page, atATime);
  const { email, password } = await site.makeStaff(address("staff"));
  await logIn(staff, email, password, "/staff");
  await packBox(staff, box);
  await shipBox(staff, TRACKING);
  await markDelivered(staff);
  const delivered = site.now();
  // Each day the job runs a minute later: a charge follows its email after 24 hours at the earliest, to the millisecond.
  const onDay = async (day: number) => {
    await site.setClock(new Date(delivered.getTime() + day * (86_400_000 + 60_000)));
    const counts = await site.daily();
    await logIn(page, address("lena"));
    return counts;
  };
  const quiet = { reminders: 0, overdue: 0, labelFees: 0, purchases: 0, charged: 0 };

  expect(await onDay(15)).toMatchObject(quiet);
  await state("Return by January 26, 2027");

  expect(await onDay(16)).toMatchObject({ ...quiet, reminders: 1 });
  await expect(page.getByRole("main")).toContainText("5 days left.");
  expect(await site.daily()).toMatchObject(quiet);

  expect(await onDay(21)).toMatchObject(quiet);
  await expect(page.getByRole("main")).toContainText("Today is the last day.");
  expect(await onDay(22)).toMatchObject({ ...quiet, overdue: 1 });
  await state("Shipping paused");

  expect(await onDay(28)).toMatchObject({ ...quiet, labelFees: 1 });
  await state("Return overdue");
  expect(await onDay(29)).toMatchObject({ ...quiet, charged: 1 });

  expect(await onDay(60)).toMatchObject({ ...quiet, purchases: 1 });
  await state("Counted as purchased");
  expect(await onDay(61)).toMatchObject({ ...quiet, charged: atATime * 2 });
  await page.goto("/my-account/orders");
  await expect(page.getByRole("main")).toContainText("Counted as purchased");

  const sent = await site.sql<{ kind: string; n: number }[]>`select kind, count(*)::int n from email_outbox where kind like 'return%' or kind like '%notice' group by 1 order by 1`;
  expect(sent.map(({ kind, n }) => `${kind} ${n}`)).toEqual(["label_fee_notice 1", "purchase_notice 1", "return_overdue 1", "return_reminder 1"]);
});

test("a plan has a limit: no third order this month, no new box while one is out", async ({ page, site }) => {
  const { atATime } = planOf("Cinematic Gold");
  await join(page, "Cinematic Gold", address("max"));
  await fillBox(page, atATime);
  await page.goto("/product-type/movies");
  await addDiscs(page, atATime);
  await page.goto("/movie-que");
  const main = page.getByRole("main");
  await expect(main).toContainText("All orders used this month");
  await expect(main).toContainText("New orders open on February 5, 2027.");
  await expect(page.getByRole("button", { name: /^Place order/ })).toHaveCount(0);
  await page.goto("/checkout");
  await expect(main).toContainText("All orders used this month");

  await site.setClock(new Date("2027-02-05T17:00:00Z"));
  await site.daily();
  await logIn(page, address("max"), undefined, "/movie-que");
  await expect(main).toContainText("Next box opens later");
  await expect(page.getByRole("button", { name: /^Place order/ })).toHaveCount(0);
});

test("the format is said, changed in the queue, and remembered", async ({ page, site }) => {
  await join(page, "Cinematic Gold", address("format"));
  const films = await site.sql<{ name: string; slug: string }[]>`select t.name, t.slug from titles t where t.kind = 'movie' and not t.hidden and not t.coming_soon
    and (select count(distinct d.format) from discs d where d.title_id = t.id and d.format in ('4K UHD', 'Blu-Ray') and exists (select 1 from disc_copies c where c.disc_id = d.id and c.status = 'available')) = 2
    and (select count(*) from titles o where o.name = t.name) = 1 order by t.name limit 2`;
  expect(films).toHaveLength(2);
  const plus = async (film: { name: string }) => {
    await page.goto(`/search?s=${encodeURIComponent(film.name)}`);
    await page.getByRole("main").getByRole("button", { name: `Add ${film.name} to your queue` }).first().click();
  };
  const formats = () => site.sql`select t.name, d.format from queue_items q join discs d on d.id = q.disc_id join titles t on t.id = d.title_id order by q.position`;

  await plus(films[0]!);
  await expect(page.getByText(`${films[0]!.name} on 4K UHD is in your queue`)).toContainText("needs a 4K player");
  await look(page);
  await page.getByRole("button", { name: /Blu-ray/ }).last().click();
  await expect.poll(formats).toEqual([{ name: films[0]!.name, format: "Blu-Ray" }]);

  await plus(films[1]!);
  await expect(page.getByText(`${films[1]!.name} on Blu-ray is in your queue`)).toBeVisible();

  await page.goto("/movie-que");
  await page.getByRole("button", { name: `Blu-ray Change format of ${films[0]!.name}` }).click();
  await look(page);
  await page.getByRole("dialog").getByRole("button", { name: "Choose 4K UHD" }).click();
  await expect(page.getByRole("button", { name: `4K UHD Change format of ${films[0]!.name}` })).toBeFocused();
  await expect.poll(formats).toEqual([{ name: films[0]!.name, format: "4K UHD" }, { name: films[1]!.name, format: "Blu-Ray" }]);
});

test("pausing with an order 1 that waits: the member is told, and asks for it alone", async ({ page, person, site }) => {
  await join(page, "Cinematic Gold", address("waits"));
  await addDiscs(page, planOf("Cinematic Gold").atATime);
  await placeOrder(page, 1);
  await page.goto("/my-account/subscriptions");
  await page.getByRole("button", { name: "Pause plan" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause Cinematic Gold?" });
  await expect(dialog).toContainText("order 1 waits here until you resume");
  await look(page);
  await dialog.getByRole("button", { name: "Ask us to ship order 1 alone" }).click();
  await expect(dialog.getByText("You asked us to ship order 1. We'll email you.")).toBeFocused();
  await dialog.getByRole("button", { name: "Pause plan" }).click();
  await expect(page.getByText("Plan paused")).toBeVisible();

  const staff = await person();
  const login = await site.makeStaff(address("staff-waits"));
  await logIn(staff, login.email, login.password, "/staff");
  await expect(staff.getByRole("main")).toContainText(/one order|single order/i);
});

test("the last copy goes to the first member, the other one swaps", async ({ page, person, site }) => {
  const { atATime } = planOf("Cinematic Gold");
  const other = await person();
  await join(page, "Cinematic Gold", address("first"));
  await join(other, "Cinematic Gold", address("second"));
  const [wanted] = await addDiscs(page, atATime);
  expect((await addDiscs(other, atATime))[0]).toBe(wanted);
  await site.sql`update disc_copies set status = 'damaged' where id in (
    select id from (select id, row_number() over (partition by disc_id) as n from disc_copies where status = 'available'
      and disc_id = (select disc_id from queue_items order by position limit 1)) c where n > 1)`;
  await openCheckout(other, 1);
  await placeOrder(page, 1);
  await finishCheckout(other, 1);
  await expect(other.getByText(/just went out of stock/)).toBeVisible();
  await other.getByRole("link", { name: "Open your order" }).click();
  await expect(other.getByText("Just went out of stock. Swap it for another disc.")).toBeVisible();
  await other.getByRole("button", { name: `Back to queue : ${wanted}` }).click();
  await expect(other.getByText(`Order 1 needs ${atATime} discs. Add 1 more.`)).toBeVisible();
  await other.goto("/movie-que");
  await expect(other.getByRole("list", { name: /^Your queue/ }).getByText("Out of stock. We skip it until a copy comes back.")).toBeVisible();
});

test("two tabs place one order", async ({ page, context }) => {
  const { atATime } = planOf("Cinematic Gold");
  await join(page, "Cinematic Gold", address("tabs"));
  await addDiscs(page, atATime);
  await openCheckout(page, 1);
  const second = await context.newPage();
  await second.goto("/checkout");
  await finishCheckout(page, 1);
  await expect(page.getByRole("heading", { level: 1, name: "Order 1 is placed" })).toBeVisible();
  await finishCheckout(second, 1);
  await expect(second.getByRole("alert").first()).toBeVisible();
  await page.goto("/my-account/orders");
  await expect(page.getByRole("main")).toContainText(`${atATime} discs`);
  await expect(page.getByRole("region", { name: /^Order \d of box/ })).toHaveCount(1);
});

test.describe("the staff area", () => {
  test.use({ allowErrors: [/status of 404/] });

  test("a member cannot open it, staff can", async ({ page, site }) => {
    await signUpFor(page, "Cinematic Gold", address("eve"));
    for (const path of ["/staff", "/staff/orders", "/staff/check-in", "/staff/titles", "/staff/emails", "/staff/members"]) {
      expect((await page.goto(path))?.status(), path).toBe(404);
    }
    await page.context().clearCookies();
    await page.goto("/staff/orders");
    await expect(page, "logged out").toHaveURL("/my-account?next=%2Fstaff%2Forders");
    const staff = await site.makeStaff(address("staff"));
    await logIn(page, staff.email, staff.password, "/staff/orders");
    // The menu at the side, or the bar at the bottom of a phone.
    await expect(page.getByRole("navigation", { name: /^(Staff|Daily work)$/ }).filter({ visible: true })).toHaveCount(1);
  });
});

const TEST_KEYS = /^sk_test_\w{12}/.test(process.env.STRIPE_SECRET_KEY ?? "") && /^pk_test_\w{12}/.test(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");

// Stripe checks the time, so the clock stays real. The page of its test bank breaks its own content policy with a small picture.
test.describe("with Stripe test keys", () => {
  test.use({ settings: { PAYMENTS_MODE: "stripe" }, realTime: true, allowErrors: [/status of 402|data:image\/png\S* violates .*"img-src 'self'"/] });
  test.skip(!TEST_KEYS, "No Stripe test keys in .env");

  test("a refused card, then 4242 pays for the plan", async ({ page, site }) => {
    const { first } = planOf("Cinematic Gold");
    await signUpFor(page, "Cinematic Gold", address("stripe"));
    await useCode(page, "20OFF");
    await payByCard(page, first, "4000 0000 0000 0002", page.getByRole("alert").filter({ hasText: /declined/ }));
    await payByCard(page, first, "4242 4242 4242 4242", welcome(page));
    expect(await site.sql`select amount_cents, status from payments where status = 'succeeded'`).toEqual([{ amount_cents: 3999, status: "succeeded" }]);
    expect(await site.sql`select last4, is_default from payment_methods`, "only the card that paid is kept").toEqual([{ last4: "4242", is_default: true }]);
  });

  test("staff send a part of the money back, and the member sees it", async ({ page, site }) => {
    const { price } = planOf("Cinematic Gold");
    await signUpFor(page, "Cinematic Gold", address("refund"));
    await payByCard(page, price, "4242 4242 4242 4242", welcome(page));
    const [member] = await site.sql`select id from users where email = ${address("refund")}`;
    const memberLogin = await page.context().cookies();
    await page.context().clearCookies();
    const staff = await site.makeStaff(address("refund-staff"));
    await logIn(page, staff.email, staff.password, `/staff/members/${member!.id}`);
    await page.getByText("Refund", { exact: true }).click();
    await expect(page.getByLabel("Amount")).toHaveValue(price);
    await page.getByLabel("Amount").fill("$10.00");
    await page.getByLabel("Why?").fill("First box came late");
    await page.getByRole("button", { name: "Send the money back" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /can't be undone/ })).toBeVisible();
    expect(await site.sql`select refunded_cents from payments`, "nothing before the second yes").toEqual([{ refunded_cents: 0 }]);
    await page.getByRole("button", { name: "Yes, send the money back" }).click();
    await expect(page.getByText("$10.00 went back")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Sent back \$10\.00: "First box came late"/)).toBeVisible();
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
    expect(await site.sql`select refunded_cents, status from payments`).toEqual([{ refunded_cents: 1000, status: "succeeded" }]);
    await page.context().clearCookies();
    await page.context().addCookies(memberLogin);
    await page.goto("/my-account/subscriptions");
    await expect(page.getByText("Paid, $10.00 sent back").filter({ visible: true })).toBeVisible();
  });

  test("a card whose bank asks: one confirmation pays the month and keeps the card", async ({ page, site }) => {
    const { price } = planOf("Cinematic Gold");
    await signUpFor(page, "Cinematic Gold", address("bank"));
    // A second question would keep this from reaching the welcome page.
    await payByCard(page, price, "4000 0025 0000 3155", bankAsks(page));
    await answerBank(page, "Complete");
    await expect(welcome(page)).toBeVisible({ timeout: 30_000 });
    expect(await site.sql`select amount_cents, status from payments`).toEqual([{ amount_cents: 4999, status: "succeeded" }]);
    expect(await site.sql`select last4, is_default from payment_methods`).toEqual([{ last4: "3155", is_default: true }]);
  });

  test("the bank says no: nothing is paid or kept, and another card starts the plan", async ({ page, site }) => {
    const { price } = planOf("Cinematic Gold");
    await signUpFor(page, "Cinematic Gold", address("no"));
    await payByCard(page, price, "4000 0025 0000 3155", bankAsks(page));
    await answerBank(page, "Fail");
    await expect(page.getByRole("alert").filter({ hasText: /bank didn't confirm/ })).toBeVisible({ timeout: 30_000 });
    expect([await site.sql`select 1 from subscriptions`, await site.sql`select 1 from payment_methods`]).toEqual([[], []]);
    await payByCard(page, price, "4242 4242 4242 4242", welcome(page));
    expect(await site.sql`select last4 from payment_methods`).toEqual([{ last4: "4242" }]);
  });
});
