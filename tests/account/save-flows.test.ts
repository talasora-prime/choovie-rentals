import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { users } from "../../src/db/schema";
import { listAddresses, parseAddress, saveAddress } from "../../src/lib/account/addresses";
import { updateAccountDetails } from "../../src/lib/account/details";
import { authenticate, registerMember } from "../../src/lib/auth/users";
import { emptyAccountTables, finishDatabase, migrateLoginDatabase } from "../auth/db";

before(async () => {
  await migrateLoginDatabase();
});

beforeEach(async () => {
  await emptyAccountTables();
});

after(async () => {
  await finishDatabase();
});

async function member(username: string) {
  const created = await registerMember({
    email: `${username}@example.com`,
    username,
    password: "password-1",
    displayName: username,
  });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error("register failed");
  return created.memberId;
}

async function stored(memberId: string) {
  const [row] = await db().select().from(users).where(eq(users.id, memberId)).limit(1);
  assert.ok(row?.passwordHash);
  return row;
}

test("username and display-name saves keep the password and replace the old login", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  const before = await stored(ada);
  const beyBefore = await stored(bey);

  const renamed = await updateAccountDetails(ada, {
    username: "ada2",
    email: "ada@example.com",
    displayName: "Augusta",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  assert.equal(renamed.ok, true);
  const after = await stored(ada);
  assert.equal(after.username, "ada2");
  assert.equal(after.name, "Augusta");
  assert.equal(after.email, "ada@example.com");
  assert.equal(after.passwordHash, before.passwordHash);
  assert.equal(await authenticate("ada", "password-1"), null);
  assert.equal((await authenticate("ada2", "password-1"))?.id, ada);
  assert.equal((await authenticate("ada@example.com", "password-1"))?.id, ada);

  const sameCase = await updateAccountDetails(ada, { email: "Ada@Example.com", username: "ada2", displayName: "Augusta" });
  assert.equal(sameCase.ok, true);
  assert.equal((await stored(ada)).passwordHash, before.passwordHash);

  const rejected = await updateAccountDetails(ada, { username: "ada3", currentPassword: "not-the-password" });
  assert.equal(rejected.ok, false);
  assert.equal((await stored(ada)).username, "ada2");

  const duplicate = await updateAccountDetails(ada, { username: "bey", email: "ada@example.com" });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.match(duplicate.error, /already exists/);
  assert.equal((await stored(bey)).passwordHash, beyBefore.passwordHash);
  assert.equal((await authenticate("bey", "password-1"))?.id, bey);

  const invalid = await updateAccountDetails(ada, { username: "a" });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.field, "username");

  const spoofed = await updateAccountDetails(ada, { userId: bey, username: "taken-over" });
  assert.equal(spoofed.ok, false);
  assert.equal((await stored(ada)).username, "ada2");
  assert.equal((await stored(bey)).username, "bey");
});

test("email and password changes still require the current password and confirmation", async () => {
  const ada = await member("ada");
  const before = await stored(ada);

  const missing = await updateAccountDetails(ada, { email: "ada2@example.com", username: "ada", currentPassword: "" });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.field, "currentPassword");
  assert.equal((await stored(ada)).email, "ada@example.com");
  assert.equal((await authenticate("ada@example.com", "password-1"))?.id, ada);

  const wrong = await updateAccountDetails(ada, { email: "ada2@example.com", username: "ada", currentPassword: "wrong-password" });
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.field, "currentPassword");
  assert.equal((await stored(ada)).passwordHash, before.passwordHash);

  const mismatch = await updateAccountDetails(ada, {
    username: "ada",
    email: "ada@example.com",
    currentPassword: "password-1",
    newPassword: "password-9",
    confirmPassword: "password-8",
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.field, "confirmPassword");
  assert.equal((await stored(ada)).passwordHash, before.passwordHash);
  assert.equal((await authenticate("ada", "password-1"))?.id, ada);

  const weak = await updateAccountDetails(ada, {
    username: "ada",
    currentPassword: "password-1",
    newPassword: "short",
    confirmPassword: "short",
  });
  assert.equal(weak.ok, false);
  if (!weak.ok) assert.equal(weak.field, "newPassword");

  const changedEmail = await updateAccountDetails(ada, {
    email: "ada2@example.com",
    username: "ada",
    displayName: "Ada",
    currentPassword: "password-1",
    newPassword: "",
    confirmPassword: "",
  });
  assert.equal(changedEmail.ok, true);
  assert.equal(await authenticate("ada@example.com", "password-1"), null);
  assert.equal((await authenticate("ada2@example.com", "password-1"))?.id, ada);
  assert.equal((await authenticate("ada", "password-1"))?.id, ada);
  assert.equal((await stored(ada)).passwordHash, before.passwordHash);

  const changedPassword = await updateAccountDetails(ada, {
    email: "ada2@example.com",
    username: "ada",
    currentPassword: "password-1",
    newPassword: "password-9",
    confirmPassword: "password-9",
  });
  assert.equal(changedPassword.ok, true);
  assert.notEqual((await stored(ada)).passwordHash, before.passwordHash);
  assert.equal(await authenticate("ada", "password-1"), null);
  assert.equal(await authenticate("ada2@example.com", "password-1"), null);
  assert.equal((await authenticate("ada", "password-9"))?.id, ada);
  assert.equal((await authenticate("ada2@example.com", "password-9"))?.id, ada);
});

test("billing and shipping saves stay on that member and that address type", async () => {
  const ada = await member("ada");
  const bey = await member("bey");
  const billing = parseAddress({
    kind: "billing",
    fullName: "Ada Lovelace",
    line1: "1 Analytical Way",
    line2: "",
    city: "London",
    region: "LDN",
    postalCode: "W1",
    country: "UK",
    phone: "",
  });
  const shipping = parseAddress({
    kind: "shipping",
    fullName: "Ada Lovelace",
    line1: "2 Delivery Lane",
    line2: "Unit 4",
    city: "Paris",
    region: "IDF",
    postalCode: "75001",
    country: "France",
    phone: "555",
  });
  assert.equal(billing.ok && shipping.ok, true);
  if (!billing.ok || !shipping.ok) return;
  await saveAddress(ada, billing.value);
  await saveAddress(ada, shipping.value);
  const edited = { ...billing.value, line1: "9 Revised Street", city: "Oxford" };
  await saveAddress(ada, edited);

  const rows = await listAddresses(ada);
  const savedBilling = rows.find((row) => row.kind === "billing");
  const savedShipping = rows.find((row) => row.kind === "shipping");
  assert.equal(savedBilling?.line1, "9 Revised Street");
  assert.equal(savedBilling?.city, "Oxford");
  assert.equal(savedShipping?.line1, "2 Delivery Lane");
  assert.equal(savedShipping?.line2, "Unit 4");
  assert.equal((await listAddresses(bey)).length, 0);

  const invalid = parseAddress({ kind: "billing", fullName: "", line1: "", city: "", region: "", postalCode: "" });
  assert.equal(invalid.ok, false);
  assert.equal((await listAddresses(ada)).length, 2);
});
