import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("cart migrations are ordered after the applied stripe events entry", () => {
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  const tags = journal.entries.map((entry: { tag: string }) => entry.tag);
  // These are on every database already. New ones come after them, later than the last: drizzle skips an older time without a word.
  assert.deepEqual(tags.slice(0, 10), [
    "0000_init",
    "0001_black_wrecker",
    "0002_rental_orders",
    "0003_stripe_events",
    "0004_priority_shipping",
    "0005_checkout_snapshot",
    "0006_password_reset_delivery",
    "0007_catalog_demo_membership",
    "0008_rental_operations",
    "0009_ended_logins",
  ]);
  const times: number[] = journal.entries.map((entry: { when: number }) => entry.when);
  assert.deepEqual(times, [...new Set(times)].sort((a, b) => a - b));
  const when = Object.fromEntries(journal.entries.map((entry: { tag: string; when: number }) => [entry.tag, entry.when]));
  assert.equal(when["0000_init"], 1792436354506);
  assert.equal(when["0001_black_wrecker"], 1792576022608);
  assert.equal(when["0002_rental_orders"], 1792580400000);
  assert.equal(when["0003_stripe_events"], 1792666800000);
  assert.equal(when["0004_priority_shipping"], 1792666800001);
  assert.equal(when["0005_checkout_snapshot"], 1792666800002);
  assert.equal(when["0006_password_reset_delivery"], 1792666800010);
  assert.equal(when["0007_catalog_demo_membership"], 1792932000000);
  assert.ok(when["0007_catalog_demo_membership"] > when["0006_password_reset_delivery"]);
  const priority = readFileSync("drizzle/0004_priority_shipping.sql", "utf8");
  const snapshot = readFileSync("drizzle/0005_checkout_snapshot.sql", "utf8");
  assert.match(priority, /DROP CONSTRAINT IF EXISTS "rental_orders_ground_free"/);
  assert.match(priority, /ADD COLUMN IF NOT EXISTS "stripe_payment_intent_id"/);
  assert.match(priority, /CREATE TABLE IF NOT EXISTS "checkout_payments"/);
  assert.match(snapshot, /ADD COLUMN IF NOT EXISTS "billing"/);
  assert.match(snapshot, /ALTER COLUMN "lines" SET NOT NULL/);
});
