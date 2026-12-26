// Security review: calls every page, route and server action of a copy that runs on this computer, as a visitor, as another
// member and as staff. Not part of `npm test`: it needs a build, a running server and a throwaway database.
//   SITE=https://choovie.localhost:55650 DATABASE_URL=... npx tsx tests/security/running-app.mts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../../src/db";
import { boxes, emailOutbox, paymentMethods, rentalOrderLines, rentalOrders, users } from "../../src/db/schema";
import { startPlan } from "../../src/lib/account/subscription";
import { fillFromQueue, readCart } from "../../src/lib/cart/service";
import { placeOrder } from "../../src/lib/checkout/service";
import { addToQueue } from "../../src/lib/queue/queue";

const SITE = process.env.SITE ?? "";
assert.match(SITE, /^https?:\/\/([a-z0-9-]+\.)?(localhost|127\.0\.0\.1)(:\d+)?$/, "only a copy on this computer");
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"; // Caddy's own local certificate
const require = createRequire(import.meta.url);
(globalThis as Record<string, unknown>).__webpack_require__ ??= () => ({});
const { encodeReply } = require("next/dist/compiled/react-server-dom-webpack/client.node.js") as { encodeReply: (value: unknown) => Promise<string | FormData> };
type Manifest = { node: Record<string, { exportedName: string; filename: string; workers: Record<string, unknown> }> };
const manifest = JSON.parse(await readFile(".next/server/server-reference-manifest.json", "utf8")) as Manifest;
const actions = Object.entries(manifest.node).map(([id, one]) => ({ id, name: one.exportedName, file: one.filename, page: Object.keys(one.workers)[0]!.replace(/^app/, "").replace(/\/page$/, "") || "/" }));

let bad = 0;
const check = (ok: boolean, what: string) => { if (!ok) bad += 1; console.log(`${ok ? "ok  " : "BAD "} ${what}`); };

class Browser {
  jar = new Map<string, string>();
  constructor(readonly name: string) {}
  async ask(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
    const cookie = [...this.jar].map(([key, value]) => `${key}=${value}`).join("; ");
    const response = await fetch(SITE + path, { redirect: "manual", ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } });
    this.flags = response.headers.getSetCookie().filter((one) => one.includes("session-token=")).at(-1) ?? this.flags;
    for (const line of response.headers.getSetCookie()) {
      const [, key, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      if (value) this.jar.set(key!, value); else this.jar.delete(key!);
    }
    return { status: response.status, headers: response.headers, text: await response.text() };
  }
  flags = "";
  async act(name: string, args: unknown[], headers: Record<string, string> = {}) {
    const action = actions.find((one) => one.name === name)!;
    const body = await encodeReply(args);
    const page = action.page.replace("[number]", "1").replace("[id]", randomUUID()).replace("[slug]", "x");
    return this.ask(page, { method: "POST", body, headers: { "next-action": action.id, accept: "text/x-component", origin: SITE, ...(typeof body === "string" ? { "content-type": "text/plain;charset=UTF-8" } : {}), ...headers } });
  }
  form(name: string, fields: Record<string, string>, headers?: Record<string, string>) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return this.act(name, [{ status: "idle" }, form], headers);
  }
}

/** Everything somebody could change, as one text. */
async function everything() {
  const tables = ["users", "addresses", "payment_methods", "subscriptions", "queue_items", "cart_lines", "rental_orders", "rental_order_lines", "boxes", "fees", "payments", "disc_issues", "disc_copies", "discount_codes", "titles", "discs", "job_runs", "audit_log"];
  const parts = [];
  for (const table of tables) {
    const [row] = await db().execute<{ sum: string }>(sql.raw(`select count(*) || ':' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as sum from ${table} t`));
    parts.push(`${table} ${row!.sum}`);
  }
  return parts;
}
async function unchanged(what: string, work: () => Promise<void>) {
  const before = await everything();
  await work();
  const after = await everything();
  check(before.join() === after.join(), `${what}: nothing changed${before.join() === after.join() ? "" : ` BUT ${after.filter((one, i) => one !== before[i]).join(", ")}`}`);
}

const run = randomUUID().slice(0, 8);
const password = `pass-${run}`;
const people = Object.fromEntries(["a", "b", "staff", "admin"].map((name) => [name, new Browser(name)])) as Record<"a" | "b" | "staff" | "admin", Browser>;
const ids: Record<string, string> = {};
await db().execute(sql`delete from rate_limits`);
for (const [name, browser] of Object.entries(people)) {
  await browser.form("registerAction", { email: `${name}-${run}@example.com`, password, displayName: `<img src=x onerror=alert(1)>${name}` });
  const [row] = await db().select().from(users).where(eq(users.email, `${name}-${run}@example.com`));
  assert.ok(row, `${name} registered`);
  ids[name] = row.id;
}
for (const role of ["staff", "admin"] as const) await db().update(users).set({ role }).where(eq(users.id, ids[role]!));

// Member B has a plan, a card, an address, a queue, and a box with order 1.
const free = await db().execute<{ id: string }>(sql`select d.id from discs d join titles t on t.id = d.title_id where not t.hidden and not t.coming_soon and (select count(*) from disc_copies c where c.disc_id = d.id and c.status = 'available') > 0 order by t.slug limit 14`);
assert.ok((await startPlan(ids.b!, "cinematic-gold", null)).ok);
for (const { id } of free) await addToQueue(ids.b!, id);
await fillFromQueue(ids.b!);
const address = { fullName: "<b>Bey</b>", line1: "1 Secret St", line2: "", city: "Milwaukee", region: "WI", postalCode: "53202", phone: "" };
const placed = await placeOrder({ id: ids.b!, email: `b-${run}@example.com` }, { key: randomUUID(), discIds: (await readCart(ids.b!)).map((one) => one.discId), service: "ground", shipping: address, billing: null, notes: "<script>alert(1)</script>", termsAccepted: true });
assert.ok(placed.ok);
const [order] = await db().select().from(rentalOrders).where(eq(rentalOrders.id, placed.orderId));
const [box] = await db().select().from(boxes).where(eq(boxes.id, order!.boxId!));
const [line] = await db().select().from(rentalOrderLines).where(eq(rentalOrderLines.orderId, order!.id));
const [card] = await db().insert(paymentMethods).values({ userId: ids.b!, stripePaymentMethodId: `pm_${run}`, brand: "visa", last4: "4242", expMonth: 1, expYear: 2031, isDefault: true }).returning();

const [mail] = await db().select().from(emailOutbox).where(eq(emailOutbox.memberId, ids.b!)).limit(1);
assert.ok(mail, "B has an email");

const visitor = new Browser("visitor");
const secrets = [`b-${run}@example.com`, "Secret St", ids.b!];
const leaks = (text: string) => secrets.filter((secret) => text.includes(secret));

console.log("\n== Cookies");
if (SITE.startsWith("http:")) console.log("skip  the cookie is only Secure over https");
else check(/^__Secure-authjs\.session-token=.+; Path=\/;.*HttpOnly/i.test(people.a.flags) && /; Secure/i.test(people.a.flags) && /SameSite=Lax/i.test(people.a.flags), `session cookie: ${people.a.flags.replace(/=[^;]+/, "=...")}`);

console.log("\n== Pages");
const routes = Object.keys(JSON.parse(await readFile(".next/server/app-paths-manifest.json", "utf8")) as object).filter((one) => one.endsWith("/page")).map((one) => one.replace(/\/page$/, "") || "/");
const real = (path: string) => path.replace("[number]", String(box!.number)).replace("/placed/[id]", `/placed/${order!.id}`).replace("/emails/[id]", `/emails/${mail!.id}`).replace("[id]", ids.b!).replace("[slug]", "made");
for (const path of routes.filter((one) => one !== "/_not-found" && one !== "/_global-error").sort()) {
  for (const who of [visitor, people.a]) {
    // Asking for the inner part only, as a click in the browser does, must not skip the check in the layout.
    const parts = path.split("/").filter(Boolean);
    const segments = real(path).split("/").filter(Boolean).map((value, i) => (parts[i]!.startsWith("[") ? [parts[i]!.slice(1, -1), value, "d", null] : value));
    const tree = encodeURIComponent(JSON.stringify(["", { children: segments.reduceRight<unknown>((inner, one) => [one, { children: inner }], ["__PAGE__", {}, null, "refetch"]) }, null, null]));
    for (const headers of [{}, { rsc: "1" }, { rsc: "1", "next-router-state-tree": tree }, { rsc: "1", "next-router-prefetch": "1" }, { rsc: "1", "next-router-segment-prefetch": "/_tree" }] as Record<string, string>[]) {
      let answer = await who.ask(real(path), { headers });
      // Next.js first adds its own ?_rsc to the address.
      const more = answer.headers.get("location") ?? "";
      if (answer.status === 307 && more.includes("_rsc")) answer = await who.ask(more.replace(SITE, ""), { headers });
      // An address with an id in it comes back in the answer. That is not a leak.
      const wrong = [...leaks(answer.text.replaceAll(real(path).slice(1), "").replaceAll(real(path).split("/").at(-1) || "\0", "")).map((one) => `shows ${one}`)];
      // "/_tree" is only the names of the folders, no content.
      const refused = answer.status === 404 || (headers.rsc && /NEXT_HTTP_ERROR_FALLBACK;404|"notFound"/.test(answer.text));
      // A visitor is sent to the login page, a member gets the normal 404.
      const toLogin = (answer.status === 307 && /^\/my-account\?next=/.test(more.replace(SITE, ""))) || (headers.rsc && /NEXT_REDIRECT;[a-z]+;\/my-account\?next=/.test(answer.text));
      if (path.startsWith("/staff") && !headers["next-router-segment-prefetch"] && !(refused || (who === visitor && toLogin))) wrong.push(`status ${answer.status}`);
      if (answer.status >= 500) wrong.push(`status ${answer.status}`);
      if (!/noindex/.test(answer.headers.get("x-robots-tag") ?? "")) wrong.push("no noindex");
      if (!/no-store/.test(answer.headers.get("cache-control") ?? "")) wrong.push(`cache-control ${answer.headers.get("cache-control")}`);
      if (wrong.length) check(false, `${who.name} ${path} ${JSON.stringify(headers).slice(0, 60)}: ${wrong.join(", ")}`);
    }
  }
}
console.log(`${routes.length} pages, 5 ways each, as visitor and as member A`);
const slip = await people.staff.ask(`/staff/boxes/${box!.number}`);
check(slip.status === 200 && !slip.text.includes("<b>Bey</b>") && !slip.text.includes("<script>alert(1)") && !slip.text.includes("<img src=x"), "staff see B's box with every tag escaped");

console.log("\n== Server actions");
const evil: Record<string, string> = {
  boxId: box!.id, lineId: line!.lineId, id: card!.id, feeId: randomUUID(), emailId: randomUUID(), codeId: randomUUID(), titleId: randomUUID(), discId: free[0]!.id, copyId: line!.copyId!, slug: "made", memberId: ids.b!, userId: ids.b!,
  code: "FREE100", percentOff: "100", tracking: "9400100000000000000001", note: "x", reason: "x", amount: "1", kind: "billing", to: "retired", count: "1", active: "yes", format: "DVD", cost: "1", name: "x",
};
const own = new Set(["loginAction", "registerAction", "lostPasswordAction", "newPasswordAction", "logoutAction", "readStripeKeyAction", "registerForPlan", "logInForPlan", "useAnotherAccount"]);
const argsFor = (name: string): unknown[] => {
  if (name === "packAction") return [box!.id, "CH-22222"];
  if (name === "checkInAction") return ["CH-22222", "ok"];
  if (["moveBackAction", "putBackAction"].includes(name)) return [free[0]!.id];
  if (name === "startOrderAction") return [free.map((one) => one.id)];
  if (name === "saveCardAction") return ["seti_1"];
  if (name === "placeOrderAction") return [{ key: randomUUID(), memberId: ids.b, discIds: free.slice(0, 6).map((one) => one.id), service: "priority", shippingCents: 0, amountCents: 1, shipping: address, billing: null, notes: "", termsAccepted: true }];
  const form = new FormData();
  for (const [key, value] of Object.entries(evil)) form.set(key, value);
  return [null, form];
};
for (const { name, file } of actions.filter((one) => !own.has(one.name))) {
  const staffOnly = file.includes("/staff/");
  await unchanged(`visitor calls ${name}`, async () => {
    const answer = await visitor.act(name, argsFor(name));
    if (staffOnly ? answer.status !== 404 && !answer.text.includes("Your login has ended.") : !/logged out|Log in|"status":"error"/.test(answer.text)) check(false, `visitor ${name}: ${answer.status} ${answer.text.slice(0, 200)}`);
  });
  if (staffOnly) await unchanged(`member calls ${name}`, async () => {
    const answer = await people.a.act(name, argsFor(name));
    if (answer.status !== 404) check(false, `member ${name}: ${answer.status}`);
  });
}
await unchanged("staff without the admin role calls runDailyAction", async () => check((await people.staff.act("runDailyAction", [])).status === 404, "it answers 404"));
await unchanged("A uses B's box, disc and card", async () => {
  for (const name of ["shipSingleAction", "reportDamageAction", "defaultCardAction", "removeCardAction"]) {
    const answer = await people.a.act(name, argsFor(name));
    check(answer.status === 200 && /couldn't find/.test(answer.text), `${name}: ${/"(?:error|message)":"([^"]+)/.exec(answer.text)?.[1] ?? answer.text.slice(0, 200)}`);
  }
});
check((await people.a.ask(`/checkout/placed/${order!.id}`)).text.includes("Secret St") === false, "A opens B's order page and sees nothing");

console.log("\n== From another site");
for (const origin of ["https://evil.example", "null", "https://choovie-r2.localhost.evil.example"]) {
  await unchanged(`B's browser sends cancelPlanAction with origin ${origin}`, async () => {
    const answer = await people.b.act("cancelPlanAction", [], { origin });
    console.log(`     status ${answer.status}`);
  });
}

console.log("\n== Strange arguments");
const odd: unknown[][] = [[], [null], [null, null], [{ a: 1 }, { b: 2 }], [[1, 2], 3], ["\u0000", "\u0000"], ["x".repeat(200_000), "y"], [1e308, -1], [{ toString: "x" }], [{ length: 3 }]];
for (const { name } of actions.filter((one) => !["logoutAction", "logoutEverywhereAction", "runDailyAction"].includes(one.name))) {
  const crashed = [];
  for (const [i, args] of odd.entries()) {
    const answer = await (name.startsWith("register") || name.startsWith("login") ? visitor : people.a).act(name, args);
    if (answer.status >= 500) crashed.push(i);
    if (/node_modules|\.next\/|postgres|select "|insert into|at .*\.js:\d+/.test(answer.text)) check(false, `${name} ${i} leaks server details: ${answer.text.slice(0, 300)}`);
  }
  if (crashed.length) console.log(`     ${name}: plain 500 without details for ${crashed.length} of ${odd.length}`);
}

console.log("\n== Sessions");
const copy = (from: Browser) => Object.assign(new Browser("copy"), { jar: new Map(from.jar) });
const isIn = async (who: Browser) => (await who.ask("/my-account/account-details")).status === 200;
// One of the actions above logs out.
await db().execute(sql`delete from rate_limits`);
await people.a.form("loginAction", { identifier: `a-${run}@example.com`, password });
const stolen = copy(people.a);
check(await isIn(stolen), "a copied cookie works while the member is logged in");
await people.a.form("changePasswordAction", { currentPassword: password, newPassword: `${password}-2` });
check(!(await isIn(stolen)), "after a password change the copied cookie is dead");
check(await isIn(people.a), "and the member who changed it is still in");
const early = copy(people.staff);
await db().update(users).set({ role: "member" }).where(eq(users.id, ids.staff!));
check((await early.ask("/staff")).status === 404, "a staff cookie from before loses /staff the moment the role is gone");
const kept = copy(people.a);
const phone = new Browser("phone");
await phone.form("loginAction", { identifier: `a-${run}@example.com`, password: `${password}-2`, remember: "1" });
const keptPhone = copy(phone);
await people.a.act("logoutAction", []);
check(!(await isIn(people.a)), "log out ends the session in that browser");
check(!(await isIn(kept)), "a cookie copied before log out is dead");
check((await kept.ask("/api/queue")).text.includes('"signedIn":false'), "also for the API");
const queued = await everything();
await kept.form("saveNameAction", { displayName: "Mallory" });
check(queued.join() === (await everything()).join(), "and for actions");
check((await kept.ask("/api/auth/session")).status === 404, "and nothing renews it");
check(await isIn(phone), "the member's other device stays logged in");
await phone.form("logoutEverywhereAction", {});
check(!(await isIn(phone)) && !(await isIn(keptPhone)), "log out on all devices ends every login");

console.log(`\n${bad === 0 ? "Nothing bad." : `${bad} BAD`}`);
await closeDb();
process.exitCode = bad ? 1 : 0;
