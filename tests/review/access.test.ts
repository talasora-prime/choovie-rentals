// Independent review: who may do what. Members against each other, visitors, other sites, old sessions and reset links.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { DELETE as cartDelete, GET as cartGet, POST as cartPost } from "../../src/app/api/cart/route";
import { DELETE as queueDelete, GET as queueGet, PATCH as queuePatch, POST as queuePost } from "../../src/app/api/queue/route";
import { POST as webhook } from "../../src/app/api/account/stripe/webhook/route";
import { db } from "../../src/db";
import { boxes, cartLines, discIssues, emailOutbox, paymentMethods, passwordResetOutbox, queueItems, stripeEvents, users } from "../../src/db/schema";
import { askForSingleOrder, reportDamagedDisc } from "../../src/lib/account/box-requests";
import { changeEmail, changePassword } from "../../src/lib/account/details";
import { setSessionMemberForTests } from "../../src/lib/account/member";
import { hashPassword } from "../../src/lib/auth/password";
import { safeNextPath } from "../../src/lib/auth/next-path";
import { completePasswordReset, requestPasswordReset, storeResetLink } from "../../src/lib/auth/reset";
import { authenticate, registerMember } from "../../src/lib/auth/users";
import { readPlacedOrder } from "../../src/lib/checkout/service";
import { setClockForTests } from "../../src/lib/clock";
import { makeDefaultCard, removeCard, saveCard } from "../../src/lib/payments/cards";
import { stripe } from "../../src/lib/stripe";
import { boxFor, deliveredBox, disc, emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";
import { FAKE_KEY, stripeGone } from "./stripe-stand-in";

before(migrateTestDatabase);
beforeEach(async () => { await emptyEverything(); await db().execute("truncate rate_limits, stripe_events"); setClockForTests("2027-02-10T16:00:00Z"); stripeGone(); setSessionMemberForTests(undefined); });
after(async () => { setSessionMemberForTests(undefined); stripeGone(); await finish(); });

const SITE = "https://shop.example";
const call = (path: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`${SITE}${path}`, { method, headers: { host: "shop.example", origin: SITE, "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });

test("changes from another site, without an origin, and from a visitor are refused, and nothing changes", async () => {
  const [member, film] = [await person(), await disc("Alien")];
  const changes = [["cart", "POST", cartPost], ["cart", "DELETE", cartDelete], ["queue", "POST", queuePost], ["queue", "PATCH", queuePatch], ["queue", "DELETE", queueDelete]] as const;
  for (const [path, method, route] of changes) {
    setSessionMemberForTests(member.id);
    for (const origin of ["https://evil.example", "null", "https://shop.example.evil.example", "http://shop.example:81", "https://shop.example@evil.example"]) {
      assert.equal((await route(call(`/api/${path}`, method, { discId: film.id, place: 0 }, { origin }))).status, 403, `${method} ${path} from ${origin}`);
    }
    const bare = call(`/api/${path}`, method, { discId: film.id }); bare.headers.delete("origin");
    assert.equal((await route(bare)).status, 403);
    setSessionMemberForTests(null);
    assert.equal((await route(call(`/api/${path}`, method, { discId: film.id, place: 0 }))).status, 401);
  }
  assert.equal((await db().select().from(cartLines)).length + (await db().select().from(queueItems)).length, 0);
  assert.deepEqual(await (await cartGet()).json(), { count: 0 });
  assert.equal((await (await queueGet()).json()).signedIn, false);
});

test("a member id in the body is not used, and odd bodies get an answer, not a crash", async () => {
  const [a, b, film] = [await person(), await person(), await disc("Alien")];
  setSessionMemberForTests(a.id);
  assert.equal((await queuePost(call("/api/queue", "POST", { discId: film.id, memberId: b.id, userId: b.id }))).status, 200);
  assert.deepEqual((await db().select().from(queueItems)).map((one) => one.userId), [a.id]);
  for (const body of ["", "[]", "null", "1", "{", JSON.stringify({ discId: { $ne: 1 } }), JSON.stringify({ discId: film.id, place: 1e308 }), JSON.stringify({ slug: "' or 1=1 --", format: "4K UHD" })]) {
    for (const [method, route] of [["POST", queuePost], ["PATCH", queuePatch], ["DELETE", queueDelete]] as const) {
      const status = (await route(call("/api/queue", method, body))).status;
      assert.ok(status < 500, `${method} ${body}: ${status}`);
    }
  }
});

test("member A cannot see or change anything of member B", async () => {
  const [a, b, film] = [await person(), await person(), await disc("Alien", { copies: 3 })];
  const open = await boxFor(b.id, [[film]]);
  const box = await deliveredBox(b.id, [[film]], new Date("2027-02-01T16:00:00Z"));
  assert.equal((await askForSingleOrder(a.id, open.id)).ok, false);
  assert.equal((await reportDamagedDisc(a.id, box.lines[0]!.lineId, "")).ok, false);
  assert.equal((await db().select().from(discIssues)).length, 0);
  assert.equal((await db().select().from(boxes).where(eq(boxes.id, open.id)))[0]!.singleRequestedAt, null);
  const [order] = await db().execute<{ id: string }>(`select id from rental_orders where box_id = '${open.id}'`);
  assert.equal(await readPlacedOrder(a.id, order!.id), null);
  assert.ok(await readPlacedOrder(b.id, order!.id));
  const [card] = await db().insert(paymentMethods).values({ userId: b.id, stripePaymentMethodId: "pm_b", brand: "visa", last4: "4242", expMonth: 1, expYear: 2031, isDefault: true }).returning();
  assert.equal((await makeDefaultCard(a.id, card!.id)).ok, false);
  assert.equal((await removeCard(a.id, card!.id)).ok, false);
  await db().update(users).set({ stripeCustomerId: "cus_a" }).where(eq(users.id, a.id));
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = FAKE_KEY;
  const ofB = async () => ({ livemode: false, status: "succeeded", customer: "cus_b", payment_method: { id: "pm_x", card: { brand: "visa", last4: "1", exp_month: 1, exp_year: 2031 } } }) as never;
  assert.equal((await saveCard(a.id, "seti_123", ofB)).ok, false);
  assert.equal((await db().select().from(paymentMethods)).length, 1);
});

test("Stripe events: no, wrong, old and live signatures are refused; a good one is taken once", async () => {
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = FAKE_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET = "whsec_review_only";
  const payload = (live = false) => JSON.stringify({ id: "evt_1", object: "event", livemode: live, type: "payment_intent.succeeded", data: { object: { id: "pi_unknown" } } });
  const sign = (body: string, key = secret, timestamp?: number) => stripe().webhooks.generateTestHeaderString({ payload: body, secret: key, ...(timestamp ? { timestamp } : {}) });
  const send = async (body: string, signature?: string) => (await webhook(new Request(`${SITE}/api/account/stripe/webhook`, { method: "POST", body, headers: signature ? { "stripe-signature": signature } : {} }))).status;
  assert.equal(await send(payload()), 400);
  assert.equal(await send(payload(), sign(payload(), "whsec_other")), 400);
  assert.equal(await send(payload().replace("pi_unknown", "pi_other"), sign(payload())), 400);
  assert.equal(await send(payload(), sign(payload(), secret, Math.floor(Date.now() / 1000) - 3600)), 400, "a replay of an hour ago");
  assert.equal(await send(payload(true), sign(payload(true))), 400);
  assert.equal((await db().select().from(stripeEvents)).length, 0);
  assert.equal(await send(payload(), sign(payload())), 200);
  delete process.env.STRIPE_WEBHOOK_SECRET;
  assert.equal(await send(payload(), sign(payload())), 503);
});

test("places to go back to stay on our site", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/%09/evil.example/..//evil.example", "/..//evil.example", "/.//evil.example", "javascript:alert(1)", " //evil.example", "/\n/evil.example", "/api/auth/signout", "/API/auth/signout", "/x/../api/auth/signout", "", null, 5, `/${"a".repeat(600)}`]) {
    const path = safeNextPath(bad);
    assert.equal(new URL(path, SITE).origin, SITE, String(bad));
    assert.ok(!path.startsWith("//") && !/^\/api/i.test(new URL(path, SITE).pathname), `${String(bad)} gave ${path}`);
  }
  assert.equal(safeNextPath("/checkout?a=1#b"), "/checkout?a=1#b");
});

test("reset links: used once, also by two at the same moment, dead after an hour or a newer link", async () => {
  const member = await person();
  await storeResetLink(member, "token-one");
  const both = await Promise.all([completePasswordReset("token-one", "first password"), completePasswordReset("token-one", "second password")]);
  assert.equal(both.filter((one) => one.ok).length, 1);
  await storeResetLink(member, "token-two"); await storeResetLink(member, "token-three");
  assert.equal((await completePasswordReset("token-two", "another password")).ok, false);
  setClockForTests("2027-02-10T17:00:00Z");
  assert.equal((await completePasswordReset("token-three", "another password")).ok, false);
});

test("asking for a reset says and logs nothing about who exists, and the staff list has no link", async () => {
  const member = await person("member", "ada@example.com");
  const logged: string[] = [];
  const old = console.error; console.error = (...parts) => { logged.push(parts.join(" ")); };
  try { for (const name of ["ada@example.com", "nobody@example.com"]) await requestPasswordReset(name, new Headers()); } finally { console.error = old; }
  assert.deepEqual(logged, []);
  const [mail] = await db().select().from(emailOutbox).where(eq(emailOutbox.memberId, member.id));
  const [link] = await db().select().from(passwordResetOutbox);
  assert.ok(link && !JSON.stringify(mail).includes(link.resetPath.split("token=")[1]!));
});

// ---- findings

for (const act of ["password", "email"] as const) {
  test(`an unused reset link is dead after the member changed the ${act}`, async () => {
    const [member] = await db().insert(users).values({ email: `${act}@example.com`, username: `u-${act}`, passwordHash: await hashPassword("old password") }).returning();
    await storeResetLink(member!, `link-${act}`);
    const done = act === "password" ? await changePassword(member!.id, { currentPassword: "old password", newPassword: "my new password" }) : await changeEmail(member!.id, { currentPassword: "old password", email: "new@example.com" });
    assert.ok(done.ok);
    assert.equal((await completePasswordReset(`link-${act}`, "attacker password")).ok, false, `after a new ${act}`);
  });
}

test("a character Postgres refuses does not crash the sign-up or show personal data in an error", async () => {
  let message = "";
  const result = await registerMember({ email: "ada@example.com", password: "a good password", displayName: "Ada\u0000" }).catch((error: unknown) => { message = String(error); return null; });
  assert.equal(message.includes("scrypt$") || message.includes("ada@example.com"), false, message.replace(/scrypt\$\S+/, "scrypt$...").slice(0, 300));
  assert.ok(result);
});

test("the same character in a login or a cart request is not a crash", async () => {
  await assert.doesNotReject(authenticate("ada\u0000", "x"));
  setSessionMemberForTests((await person()).id);
  assert.ok((await cartPost(call("/api/cart", "POST", { slug: "a\u0000", format: "4K UHD" }))).status < 500);
});


