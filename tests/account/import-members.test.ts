// Members of the old shop, from a CSV with WordPress and WooCommerce's field names. Every person here is made up.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { addresses, emailOutbox, users } from "../../src/db/schema";
import { setClockForTests } from "../../src/lib/clock";
import { readCsv } from "../../src/lib/members/csv";
import { importMembers } from "../../src/lib/members/import";
import { audits, emptyEverything, finish, migrateTestDatabase, person } from "../staff/fixtures";

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
});
after(finish);

const HEAD = "user_login,user_email,first_name,last_name,display_name,user_registered,shipping_first_name,shipping_last_name,shipping_address_1,shipping_address_2,shipping_city,shipping_state,shipping_postcode,shipping_country,billing_address_1,billing_city,billing_state,billing_postcode,billing_country,billing_phone";
const FILE = `\uFEFF${HEAD}\r
ada.l,Ada@Example.com,Ada,"Lane, Jr.",ada,2024-05-01 12:30:00,Ada,Lane,"12 ""Old"" Mill Rd","Apt 3\nrear",Milwaukee,WI,53202,US,1 Bank St,Madison,wi,53703-1234,US,414-555-0100\r
ben@example.com,ben@example.com,,,Ben B,,,,,,,,,,,,,,,\r
ada.L,cy@example.com,Cy,,,2024-13-45 00:00:00,Cy,,5 Rue X,,Paris,,75001,FR,,,,,,\r
dan,not-an-email,Dan,,,,,,,,,,,,,,,,,\r
ada2,ADA@example.com,Ada,Two,,,,,,,,,,,,,,,,\r
\r
staffer,staff@example.com,Not,Staff,,,,,,,,,,,,,,,,\r
`;

test("a CSV with quotes, commas, line ends and a mark at the start", () => {
  assert.deepEqual(readCsv('\uFEFFA, b \r\n"x, ""y""\nz",2\r\n\r\n3,'), [{ a: 'x, "y"\nz', b: "2" }, { a: "3", b: "" }]);
  assert.throws(() => readCsv('a\n"half'), /Is it whole/);
  assert.throws(() => readCsv("a,b\n1,2\n1"), /Member 2 has 1 fields/);
  assert.deepEqual(readCsv(""), []);
});

test("a try-out reports what would happen and saves nothing; then it is saved, once", async () => {
  const staff = await person("staff", "staff@example.com");
  const expected = { added: 3, alreadyHere: 1, newLoginName: [3], badEmail: [4], twiceInFile: [5], addressLeftOut: [3] };
  assert.deepEqual(await importMembers(readCsv(FILE), { save: false }), expected);
  assert.deepEqual([(await db().select().from(users)).length, (await audits("members.imported")).length], [1, 0]);

  assert.deepEqual(await importMembers(readCsv(FILE), { save: true }), expected);
  const all = await db().select().from(users);
  const by = (email: string) => all.find((row) => row.email === email)!;
  const ada = by("ada@example.com");
  assert.deepEqual([ada.username, ada.name, ada.role, ada.passwordHash, ada.emailConfirmedAt, ada.createdAt.toISOString()], ["ada.l", "Ada Lane, Jr.", "member", null, null, "2024-05-01T12:30:00.000Z"]);
  assert.deepEqual([by("ben@example.com").username, by("ben@example.com").name, by("cy@example.com").username], ["ben", "Ben B", "cy1"]);
  assert.deepEqual([by("staff@example.com").role, by("staff@example.com").name], ["staff", staff.name], "who is here already stays as they are");
  const kept = await db().select().from(addresses).where(eq(addresses.userId, ada.id)).orderBy(addresses.kind);
  assert.deepEqual(kept.map((row) => [row.kind, row.fullName, row.line1, row.line2, row.city, row.region, row.postalCode, row.phone]), [
    ["billing", "Ada Lane, Jr.", "1 Bank St", null, "Madison", "WI", "53703-1234", "414-555-0100"],
    ["shipping", "Ada Lane", '12 "Old" Mill Rd', "Apt 3 rear", "Milwaukee", "WI", "53202", null],
  ]);
  assert.equal((await db().select().from(emailOutbox)).length, 0, "nobody gets an email");
  assert.deepEqual(await importMembers(readCsv(FILE), { save: true }), { ...expected, added: 0, alreadyHere: 4, newLoginName: [], addressLeftOut: [] });
});

test("a file of another kind is refused with the names of its columns", async () => {
  await assert.rejects(importMembers(readCsv("name,email\nAda,ada@example.com"), { save: true }), /no column user_email\. It has: name, email/);
  await assert.rejects(importMembers([], { save: true }), /no members/);
});
