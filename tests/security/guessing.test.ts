// Guessing discount codes, and asking the search without end.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { GET as search } from "../../src/app/api/search/route";
import { setClockForTests } from "../../src/lib/clock";
import { checkTypedCode } from "../../src/lib/payments/discounts";
import { finishDatabase, migrateLoginDatabase } from "../auth/db";
import { addCode, addDisc, addMember, emptyShop } from "../support/shop";

const PROXY = "10.9.9.1";
const from = (ip: string) => new Headers({ "x-forwarded-for": ip });
const trusted = process.env.TRUSTED_PROXY;
const typesense = process.env.TYPESENSE_API_KEY;

before(async () => { await migrateLoginDatabase(); process.env.TRUSTED_PROXY = PROXY; delete process.env.TYPESENSE_API_KEY; });
beforeEach(async () => { await emptyShop(); setClockForTests("2027-02-01T18:00:00Z"); });
after(async () => {
  setClockForTests(null);
  if (trusted === undefined) delete process.env.TRUSTED_PROXY; else process.env.TRUSTED_PROXY = trusted;
  if (typesense !== undefined) process.env.TYPESENSE_API_KEY = typesense;
  await finishDatabase();
});

test("a good code works as often as the page is opened", async () => {
  await addCode();
  const ada = await addMember();
  for (let i = 0; i < 40; i += 1) assert.ok((await checkTypedCode("20off", ada, from("203.0.113.5"))).ok, String(i));
});

test("a member who guesses from many addresses is stopped, also for the right code, and may go on after 15 minutes", async () => {
  await addCode("SECRET", 50);
  const ada = await addMember();
  const guess = (code: string, i: number) => checkTypedCode(code, ada, from(`203.0.113.${i}`));
  for (let i = 1; i <= 10; i += 1) assert.match(errorOf(await guess(`NO${i}`, i)), /isn't valid/);
  assert.match(errorOf(await guess("SECRET", 11)), /Too many codes/);
  assert.ok((await checkTypedCode("SECRET", await addMember("bey"), from("203.0.113.12"))).ok, "somebody else");
  setClockForTests("2027-02-01T18:15:01Z");
  assert.ok((await guess("SECRET", 13)).ok);
});

test("an address without an account is stopped, also when it asks everything at once, and a known good code in between doesn't help", async () => {
  await addCode();
  const guess = (code: string) => checkTypedCode(code, null, from("198.51.100.7"));
  const answers = await Promise.all(Array.from({ length: 100 }, (_, i) => guess(`GUESS${i}`)));
  assert.equal(answers.filter((one) => /isn't valid/.test(errorOf(one))).length, 30);
  assert.match(errorOf(await guess("20OFF")), /Too many codes/);
  setClockForTests("2027-02-01T18:16:00Z");
  for (let i = 0; i < 29; i += 1) { await guess(`AGAIN${i}`); assert.ok((await guess("20OFF")).ok); }
  await guess("LAST");
  assert.match(errorOf(await guess("20OFF")), /Too many codes/);
  assert.ok((await checkTypedCode("20OFF", null, from("198.51.100.8"))).ok, "the neighbour");
});

test("the search takes a fast typer for a whole minute, then stops a machine and nobody else", async () => {
  await addDisc({ name: "Alien" });
  const ask = (ip: string) => search(new Request("http://localhost/api/search?s=a", { headers: from(ip) }));
  const typed = [];
  for (let i = 0; i < 12; i += 1) typed.push(...(await Promise.all(Array.from({ length: 50 }, () => ask("203.0.113.5")))));
  assert.ok(typed.every((one) => one.status === 200));
  const stopped = await ask("203.0.113.5");
  assert.equal(stopped.status, 429);
  assert.equal(stopped.headers.get("cache-control"), "no-store");
  assert.ok(Number(stopped.headers.get("retry-after")) > 0 && Number(stopped.headers.get("retry-after")) <= 60);
  assert.equal((await ask("203.0.113.6")).status, 200);
  setClockForTests("2027-02-01T18:01:01Z");
  assert.equal((await ask("203.0.113.5")).status, 200);
});

const errorOf = (answer: Awaited<ReturnType<typeof checkTypedCode>>) => (answer.ok ? "" : answer.error);
