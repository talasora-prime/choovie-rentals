// Real rows for the staff and return-rule tests. Every test database is a throwaway one.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { closeDb, db } from "../../src/db";
import * as schema from "../../src/db/schema";
import type { DiscFormat } from "../../src/lib/catalog/types";
import { setClockForTests } from "../../src/lib/clock";
import { planBySlug } from "../../src/lib/plans";
import type { UserRole } from "../../src/lib/rentals/types";
import type { Database } from "../../src/lib/staff/box-tx";
import { migrateLoginDatabase } from "../auth/db";
import { requireDisposableTarget } from "../disposable-target";

// The titles made here must never reach the search index of a developer's .env.
delete process.env.TYPESENSE_API_KEY;

const { boxes, discCopies, discs, plans, rentalOrderLines, rentalOrders, subscriptions, titles, users } = schema;

export async function migrateTestDatabase() {
  // Keys from a local .env would send these tests to the real Stripe sandbox. A test that needs a key sets its own.
  for (const name of Object.keys(process.env)) if (/^(NEXT_PUBLIC_)?STRIPE_/.test(name)) delete process.env[name];
  await migrateLoginDatabase();
}

export async function emptyEverything() {
  requireDisposableTarget(process.env.DATABASE_URL);
  await db().execute(sql`truncate users, titles, discs, disc_copies, plans, audit_log, job_runs, discount_codes, email_outbox restart identity cascade`);
}

export async function finish() {
  setClockForTests(null);
  await emptyEverything();
  await closeDb();
}

/** A second, separate connection pool, so two requests really run at the same moment. */
export function secondDatabase(): { database: Database; close: () => Promise<void> } {
  const client = postgres(requireDisposableTarget(process.env.DATABASE_URL), { max: 2 });
  return { database: drizzle(client, { schema }) as unknown as Database, close: () => client.end({ timeout: 1 }) };
}

let made = 0;
export async function person(role: UserRole = "member", email?: string) {
  made += 1;
  const username = `${role}${made}`;
  const [row] = await db().insert(users).values({ email: email ?? `${username}@example.com`, username, name: `Person ${made}`, passwordHash: "not-a-login-secret", role }).returning();
  return row!;
}

export async function planId(slug: "cinematic-gold" | "masterpiece" | "infinite") {
  const { slug: _slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular = false } = planBySlug(slug)!;
  const plan = { slug: _slug, name, priceCents, discsPerMonth, atATime, ordersPerMonth, popular };
  await db().insert(plans).values(plan).onConflictDoNothing();
  const [row] = await db().select({ id: plans.id }).from(plans).where(eq(plans.slug, slug));
  return row!.id;
}

export async function subscribe(userId: string, over: Partial<typeof subscriptions.$inferInsert> = {}, slug: "cinematic-gold" | "masterpiece" | "infinite" = "cinematic-gold") {
  const [row] = await db().insert(subscriptions).values({ userId, planId: await planId(slug), gateway: "preview", ...over }).returning();
  return row!;
}

/** A title in one format with copies. Codes are predictable: "CH-" and five letters. */
export async function disc(name: string, options: { copies?: number; cost?: number; format?: DiscFormat } = {}) {
  const [title] = await db().insert(titles).values({ slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${randomUUID().slice(0, 6)}`, name, sortName: name.toLowerCase() }).returning();
  const [row] = await db().insert(discs).values({ titleId: title!.id, format: options.format ?? "4K UHD", replacementCents: options.cost ?? 2999 }).returning();
  const copies = [];
  for (let i = 0; i < (options.copies ?? 1); i += 1) copies.push(await copyOf(row!.id));
  return { ...row!, slug: title!.slug, name, copies };
}

const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
let codes = 0;
export async function copyOf(discId: string) {
  codes += 1;
  let n = codes;
  let body = "";
  for (let i = 0; i < 5; i += 1) {
    body = LETTERS[n % LETTERS.length] + body;
    n = Math.floor(n / LETTERS.length);
  }
  const [copy] = await db().insert(discCopies).values({ discId, code: `CH-${body}` }).returning();
  return copy!;
}

export type TestDisc = Awaited<ReturnType<typeof disc>>;

/** What Lane C's placement leaves behind: a box with one or two orders and reserved copies. */
export async function boxFor(memberId: string, orders: TestDisc[][], over: Partial<typeof boxes.$inferInsert> = {}) {
  const [box] = await db()
    .insert(boxes)
    .values({ memberId, planSlug: "cinematic-gold", discsPerOrder: 6, status: orders.length === 2 ? "ready" : "open", readyAt: orders.length === 2 ? new Date() : null, ...over })
    .returning();
  const lines: { lineId: string; name: string; copyId: string; code: string }[] = [];
  for (const [index, wanted] of orders.entries()) {
    const [order] = await db()
      .insert(rentalOrders)
      .values({ memberId, idempotencyKey: randomUUID(), boxId: box!.id, slot: index + 1, billing: {}, delivery: { fullName: "Ada Member", line1: "1 Main St", city: "Milwaukee", region: "WI", postalCode: "53202" } })
      .returning();
    for (const item of wanted) {
      const [copy] = await db().update(discCopies).set({ status: "reserved" }).where(sql`${discCopies.id} = (select id from disc_copies where disc_id = ${item.id} and status = 'available' order by code limit 1)`).returning();
      assert.ok(copy, `No free copy of ${item.name}`);
      const lineId = randomUUID();
      await db().insert(rentalOrderLines).values({ orderId: order!.id, lineId, slug: item.slug, title: item.name, format: item.format, discId: item.id, copyId: copy.id });
      lines.push({ lineId, name: item.name, copyId: copy.id, code: copy.code });
    }
  }
  return { ...box!, lines };
}

let labels = 0;
export const tracking = () => `94001000000000${String((labels += 1)).padStart(8, "0")}`;

/** A box that is already with the member. */
export async function deliveredBox(memberId: string, orders: TestDisc[][], deliveredAt: Date, shippedAt = new Date(deliveredAt.getTime() - 3 * 86_400_000)) {
  const box = await boxFor(memberId, orders, { status: "delivered", shippedAt, deliveredAt, packedAt: shippedAt, trackingNumber: tracking() });
  await db().update(rentalOrderLines).set({ packedAt: shippedAt }).where(sql`order_id in (select id from rental_orders where box_id = ${box.id})`);
  await db().update(discCopies).set({ status: "out" }).where(sql`id in (select copy_id from rental_order_lines l join rental_orders o on o.id = l.order_id where o.box_id = ${box.id})`);
  return box;
}

export const readBox = async (id: string) => (await db().select().from(boxes).where(eq(boxes.id, id)))[0]!;
export const copyStatus = async (id: string) => (await db().select({ status: discCopies.status }).from(discCopies).where(eq(discCopies.id, id)))[0]!.status;
export const lineOf = async (lineId: string) => (await db().select().from(rentalOrderLines).where(eq(rentalOrderLines.lineId, lineId)))[0]!;
export const feesOf = async (memberId: string) => db().select().from(schema.fees).where(eq(schema.fees.memberId, memberId)).orderBy(schema.fees.kind, schema.fees.reason);
export const mailsOf = async (memberId: string, kind?: string) =>
  (await db().select().from(schema.emailOutbox).where(eq(schema.emailOutbox.memberId, memberId)).orderBy(schema.emailOutbox.createdAt)).filter((mail) => !kind || mail.kind === kind);
export const paymentsOf = async (memberId: string) => db().select().from(schema.payments).where(eq(schema.payments.memberId, memberId)).orderBy(schema.payments.createdAt);
export const audits = async (action?: string) => (await db().select().from(schema.auditLog)).filter((row) => !action || row.action === action);
