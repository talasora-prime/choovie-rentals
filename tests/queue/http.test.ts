import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { DELETE, GET, PATCH, POST } from "../../src/app/api/queue/route";
import { db } from "../../src/db";
import { discs, plans, queueItems, subscriptions, titles, users } from "../../src/db/schema";
import { planBySlug } from "../../src/lib/plans";
import { setQueueMemberForTests } from "../../src/lib/queue/member";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

before(async () => {
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
  await db().delete(discs);
  await db().delete(titles);
  setQueueMemberForTests(undefined);
});

after(async () => {
  setQueueMemberForTests(undefined);
  await finishDatabase();
});

async function member(username: string) {
  const [row] = await db()
    .insert(users)
    .values({ email: `${username}@example.com`, username, passwordHash: "not-a-login-secret" })
    .returning({ id: users.id });
  assert.ok(row);
  return row.id;
}

async function subscribe(userId: string, status: "active" | "paused" | "cancelled", slug: "cinematic-gold" | "masterpiece" | "infinite" = "cinematic-gold") {
  const plan = planBySlug(slug);
  assert.ok(plan);
  const [existing] = await db().select({ id: plans.id }).from(plans).where(eq(plans.slug, slug)).limit(1);
  const planId =
    existing?.id ??
    (
      await db()
        .insert(plans)
        .values({
          slug: plan.slug,
          name: plan.name,
          priceCents: plan.priceCents,
          discsPerMonth: plan.discsPerMonth,
          atATime: plan.atATime,
          ordersPerMonth: plan.ordersPerMonth,
        })
        .returning({ id: plans.id })
    )[0]?.id;
  assert.ok(planId);
  await db().insert(subscriptions).values({ userId, planId, status });
}

async function disc(slug: string, format: "4K UHD" | "Blu-Ray" | "DVD") {
  const [title] = await db().insert(titles).values({ slug, name: slug, kind: "movie" }).returning({ id: titles.id });
  assert.ok(title);
  const [row] = await db().insert(discs).values({ titleId: title.id, format }).returning({ id: discs.id });
  assert.ok(row);
  return row.id;
}

function call(method: string, body?: unknown) {
  return new Request("http://localhost/api/queue", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("guests and members without an active plan cannot change a queue", async () => {
  setQueueMemberForTests(null);
  const guest = await GET();
  assert.equal(guest.status, 401);
  const guestBody = (await guest.json()) as { code: string; redirectTo: string };
  assert.equal(guestBody.code, "unauthenticated");
  assert.equal(guestBody.redirectTo, "/my-account?next=/movie-que");

  const paused = await member("paused-queue");
  await subscribe(paused, "paused");
  const discId = await disc("paused-title", "DVD");
  setQueueMemberForTests(paused);
  const denied = await POST(call("POST", { discId }));
  assert.equal(denied.status, 403);
  assert.equal(((await denied.json()) as { redirectTo: string }).redirectTo, "/subscribe");
  assert.equal((await db().select().from(queueItems)).length, 0);

  const cancelled = await member("cancelled-queue");
  await subscribe(cancelled, "cancelled");
  setQueueMemberForTests(cancelled);
  assert.equal((await POST(call("POST", { discId }))).status, 403);

  const plain = await member("plain-queue");
  setQueueMemberForTests(plain);
  assert.equal((await POST(call("POST", { discId }))).status, 403);
  assert.equal((await db().select().from(queueItems)).length, 0);
});

test("an active member can add, reorder and remove, and the limit stops the 13th Gold title", async () => {
  const ada = await member("ada-http");
  const bey = await member("bey-http");
  await subscribe(ada, "active");
  await subscribe(bey, "active");
  const made = await disc("http-made", "4K UHD");
  const harbor = await disc("http-harbor", "Blu-Ray");
  setQueueMemberForTests(ada);

  const added = await POST(call("POST", { slug: "http-made", format: "4K UHD", memberId: bey }));
  assert.equal(added.status, 200);
  const first = (await added.json()) as { items: { discId: string }[] };
  assert.deepEqual(first.items.map((item) => item.discId), [made]);
  assert.deepEqual((await (await GET()).json()) as { items: { discId: string }[] }, first);

  const ignored = await POST(call("POST", { discId: harbor, memberId: bey, userId: bey }));
  assert.equal(ignored.status, 200);
  setQueueMemberForTests(bey);
  assert.deepEqual(((await (await GET()).json()) as { items: unknown[] }).items, []);
  setQueueMemberForTests(ada);

  const moved = await PATCH(call("PATCH", { action: "top", discId: harbor }));
  assert.equal(moved.status, 200);
  assert.equal(((await moved.json()) as { items: { discId: string }[] }).items[0]?.discId, harbor);
  const ordered = await PATCH(call("PATCH", { action: "order", order: [made, harbor] }));
  assert.deepEqual(((await ordered.json()) as { items: { discId: string; position: number }[] }).items.map((item) => item.position), [1, 2]);

  const removed = await DELETE(call("DELETE", { discId: made, memberId: bey }));
  assert.equal(removed.status, 200);
  assert.deepEqual(((await (await GET()).json()) as { items: { discId: string }[] }).items.map((item) => item.discId), [harbor]);

  const missing = await POST(call("POST", { slug: "not-a-title", format: "DVD" }));
  assert.equal(missing.status, 404);

  for (let index = 0; index < 11; index += 1) {
    const id = await disc(`http-extra-${index}`, index % 2 === 0 ? "DVD" : "Blu-Ray");
    const response = await POST(call("POST", { discId: id }));
    assert.equal(response.status, 200);
  }
  const blocked = await disc("http-thirteenth", "4K UHD");
  const limit = await POST(call("POST", { discId: blocked }));
  assert.equal(limit.status, 409);
  const body = (await limit.json()) as { code: string; items: unknown[] };
  assert.equal(body.code, "limit_reached");
  assert.equal(body.items.length, 12);
});
