import assert from "node:assert/strict";
import { test } from "node:test";
import { planBySlug } from "../../src/lib/plans";
import { decideQueueAccess, LOGIN_REDIRECT, SUBSCRIBE_REDIRECT } from "../../src/lib/queue/access";

const gold = planBySlug("cinematic-gold");

test("queue access redirects guests and members without an active plan", () => {
  assert.equal(LOGIN_REDIRECT, "/my-account?next=/movie-que");
  assert.equal(SUBSCRIBE_REDIRECT, "/subscribe");
  assert.ok(gold);
  assert.equal(decideQueueAccess(null, "active", gold).decision, "login");
  assert.equal(decideQueueAccess("member", null, null).decision, "subscribe");
  assert.equal(decideQueueAccess("member", "paused", gold).decision, "subscribe");
  assert.equal(decideQueueAccess("member", "cancelled", gold).decision, "subscribe");
  assert.equal(decideQueueAccess("member", "active", null).decision, "subscribe");
  const open = decideQueueAccess("member", "active", gold);
  assert.equal(open.decision, "ok");
  if (open.decision === "ok") assert.equal(open.plan.slug, "cinematic-gold");
});
