// Titles, copies, discount codes and the log as staff change them, also when two people do it at the same moment.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { addCopiesAction, hideTitleAction, moveCopyAction, undoAddCopiesAction, undoCopyAction, updateTitleAction } from "../../src/app/staff/_actions/stock";
import { switchCodeAction } from "../../src/app/staff/_actions/upkeep";
import { db } from "../../src/db";
import { discCopies, discountCodes, discs, titles } from "../../src/db/schema";
import { getTitle, listTitles, relatedTitles, shelf, suggest } from "../../src/lib/catalog/queries";
import { setClockForTests, shopDay } from "../../src/lib/clock";
import { packScan } from "../../src/lib/rentals/fulfilment";
import { setStaffSessionForTests } from "../../src/lib/staff/access";
import { codeStamp, readCode, updateCode } from "../../src/lib/staff/codes";
import { setActionHeadersForTests } from "../../src/lib/staff/guard";
import { readLog, type LogFilter } from "../../src/lib/staff/log";
import { logSentence } from "../../src/lib/staff/log-words";
import { createCode, switchCode } from "../../src/lib/staff/people";
import { addCopies, discStamp, moveCopy, readTitle, searchTitles, updateDisc, updateTitle, type TitleFacts } from "../../src/lib/staff/stock";
import { codeLabels, confirmDisc, setTitleHidden, titleOfCode, undoAddCopies, undoCopyMove } from "../../src/lib/staff/titles";
import { audits, boxFor, copyStatus, disc, emptyEverything, finish, migrateTestDatabase, person, secondDatabase } from "./fixtures";

const OURS = new Headers({ origin: "http://localhost", host: "localhost" });
const is404 = (error: unknown) => (error as { digest?: string } | null)?.digest === "NEXT_HTTP_ERROR_FALLBACK;404";
const fields = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
};

let second: ReturnType<typeof secondDatabase>;
before(async () => {
  delete process.env.TYPESENSE_API_KEY; // A search index on this machine does not know the titles made here.
  await migrateTestDatabase();
  second = secondDatabase();
});
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
  setActionHeadersForTests(OURS);
});
after(async () => {
  setStaffSessionForTests(undefined);
  setActionHeadersForTests(undefined);
  await second.close();
  await finish();
});

/** A title the shop shows. */
async function listed(name: string, options: Parameters<typeof disc>[1] = {}) {
  const made = await disc(name, options);
  const [title] = await db().update(titles).set({ posterKey: "made-0123abcd", genres: ["Drama"] }).where(eq(titles.slug, made.slug)).returning();
  return { ...made, titleId: title!.id };
}
const all = { section: "all", q: "", formats: [], features: [], genres: [], ratings: [], labels: [], decades: [], availableOnly: false, sort: "name", page: 1, pageSize: 50 } as const;
const inShop = async (slug: string, near: string) => ({
  page: (await getTitle(slug)) !== null,
  list: (await listTitles({ ...all, formats: [], features: [], genres: [], ratings: [], labels: [], decades: [] })).items.some((item) => item.slug === slug),
  shelf: (await shelf({ section: "movies" })).some((item) => item.slug === slug),
  suggest: (await suggest("Alien")).some((item) => item.slug === slug),
  related: (await relatedTitles(near)).some((item) => item.slug === slug),
});

test("a hidden title leaves every public list, page and search at once, and comes back", async () => {
  const staff = await person("staff");
  const [alien, dune] = [await listed("Alien"), await listed("Dune")];
  const shown = { page: true, list: true, shelf: true, suggest: true, related: true };
  assert.deepEqual(await inShop(alien.slug, dune.slug), shown);
  assert.ok((await setTitleHidden(staff, { titleId: alien.titleId, hidden: true })).ok);
  assert.deepEqual(await inShop(alien.slug, dune.slug), { page: false, list: false, shelf: false, suggest: false, related: false });
  assert.deepEqual((await searchTitles("", "hidden", 1)).rows.map((row) => row.slug), [alien.slug], "staff still find it");
  const again = await setTitleHidden(staff, { titleId: alien.titleId, hidden: true });
  assert.ok(again.ok && again.repeat);
  assert.ok((await setTitleHidden(staff, { titleId: alien.titleId, hidden: false })).ok);
  assert.deepEqual(await inShop(alien.slug, dune.slug), shown);
  assert.equal((await audits()).filter((row) => row.entity === "title").length, 2, "a repeat writes no log");
});

test("actions refuse a request from another site or without an origin, and change nothing", async () => {
  const staff = await person("staff");
  const alien = await listed("Alien");
  setStaffSessionForTests(staff.id);
  const form = fields({ titleId: alien.titleId, hidden: "yes" });
  for (const headers of [new Headers({ host: "localhost" }), new Headers({ origin: "https://evil.example", host: "localhost" }), new Headers({ origin: "null", host: "localhost" })]) {
    setActionHeadersForTests(headers);
    await assert.rejects(hideTitleAction(null, form), is404);
  }
  assert.equal((await readTitle(alien.slug))!.hidden, false);
  setActionHeadersForTests(OURS);
  const done = await hideTitleAction(null, form);
  assert.deepEqual(done!.undo, { titleId: alien.titleId, hidden: "no" });
  assert.ok((await hideTitleAction(null, fields(done!.undo!)))!.ok);
  assert.equal((await readTitle(alien.slug))!.hidden, false);
});

test("two people change the same copy at once: one wins, the other is told, the log has one line", async () => {
  const [ada, ben] = [await person("staff"), await person("staff")];
  for (let round = 0; round < 6; round += 1) {
    const alien = await disc(`Alien ${round}`);
    const copyId = alien.copies[0]!.id;
    const answers = await Promise.all([
      moveCopy(ada, { copyId, from: "available", to: "damaged", note: "cracked" }),
      moveCopy(ben, { copyId, from: "available", to: "retired", note: "worn" }, second.database),
    ]);
    assert.equal(answers.filter((answer) => answer.ok).length, 1);
    assert.match(answers.find((answer) => !answer.ok)!.message, /Someone else changed/);
    assert.equal((await audits("copy.changed")).filter((row) => row.entityId === copyId).length, 1);
  }
});

test("undo puts a copy back with its old reason, once, and only while nothing else happened", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien");
  const copyId = alien.copies[0]!.id;
  const read = async () => (await db().select().from(discCopies).where(eq(discCopies.id, copyId)))[0]!;
  const first = await moveCopy(staff, { copyId, from: "available", to: "damaged", note: "cracked" });
  setClockForTests("2027-02-01T16:01:00Z");
  const next = await moveCopy(staff, { copyId, from: "damaged", to: "available", note: "polished" });
  assert.ok(first.ok && next.ok);
  assert.match((await undoCopyMove(staff, first.undo!)).message, /changed again/);
  assert.ok((await undoCopyMove(staff, next.undo!)).ok);
  assert.deepEqual([(await read()).status, (await read()).note], ["damaged", "cracked"]);
  assert.ok(!(await undoCopyMove(staff, next.undo!)).ok, "not twice");
  assert.ok(!(await undoCopyMove(staff, { copyId, stamp: "" })).ok);
});

test("undo keeps a promise to a box, and refuses when the box took another copy", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien", { copies: 2 });
  const dune = await disc("Dune");
  const box = await boxFor((await person()).id, [[alien], [dune]]);
  const line = box.lines[0]!;
  const away = async () => {
    const moved = await moveCopy(staff, { copyId: line.copyId, from: "reserved", to: "lost", note: "not there" });
    assert.ok(moved.ok);
    return moved.undo!;
  };
  assert.ok((await undoCopyMove(staff, await away())).ok);
  assert.equal(await copyStatus(line.copyId), "reserved");
  setClockForTests("2027-02-01T16:05:00Z");
  const undo = await away();
  assert.ok((await packScan(staff, { boxId: box.id, code: alien.copies[1]!.code })).ok);
  assert.match((await undoCopyMove(staff, undo)).message, /another copy/);
  assert.equal(await copyStatus(line.copyId), "lost");
});

test("a copy change needs a reason", async () => {
  setStaffSessionForTests((await person("staff")).id);
  const alien = await disc("Alien");
  const values = { copyId: alien.copies[0]!.id, from: "available", to: "lost" };
  assert.match((await moveCopyAction(null, fields({ ...values, note: "  " })))!.message, /reason/);
  assert.equal(await copyStatus(values.copyId), "available");
  const done = await moveCopyAction(null, fields({ ...values, note: "Not on the shelf" }));
  assert.ok(done!.ok);
  assert.ok((await undoCopyAction(null, fields(done!.undo!)))!.ok);
  assert.equal(await copyStatus(values.copyId), "available");
});

test("two people add copies at once: every code is different", async () => {
  const [ada, ben] = [await person("staff"), await person("staff")];
  const alien = await disc("Alien", { copies: 0 });
  const answers = await Promise.all([addCopies(ada, { discId: alien.id, count: 50 }), addCopies(ben, { discId: alien.id, count: 50 }, second.database), addCopies(ada, { discId: alien.id, count: 20 })]);
  const codes = answers.flatMap((answer) => (answer.ok ? answer.codes : []));
  assert.equal(new Set(codes).size, 120);
  assert.equal((await db().select().from(discCopies)).length, 120);
  await assert.rejects(db().insert(discCopies).values({ discId: alien.id, code: codes[0]! }), "the database holds it too");
});

test("copies added by mistake can be taken back until something happens to one of them", async () => {
  const staff = await person("staff");
  setStaffSessionForTests(staff.id);
  const alien = await disc("Alien", { copies: 1 });
  const added = (await addCopiesAction(null, fields({ discId: alien.id, slug: alien.slug, count: "3" })))!;
  assert.ok(added.ok);
  assert.match(added.link!.href, new RegExp(`^/staff/titles/${alien.slug}/labels\\?only=CH-`));
  assert.ok((await undoAddCopiesAction(null, fields(added.undo!)))!.ok);
  assert.equal((await db().select().from(discCopies)).length, 1);

  const more = await addCopies(staff, { discId: alien.id, count: 2 });
  assert.ok(more.ok);
  const [one] = await db().select().from(discCopies).where(eq(discCopies.code, more.codes[0]!));
  setClockForTests("2027-02-01T17:00:00Z");
  assert.ok((await moveCopy(staff, { copyId: one!.id, to: "damaged", note: "x" })).ok);
  assert.ok((await moveCopy(staff, { copyId: one!.id, to: "available", note: "x" })).ok);
  assert.ok(!(await undoAddCopies(staff, { discId: alien.id, codes: more.codes })).ok);
  assert.ok(!(await undoAddCopies(staff, { discId: alien.id, codes: [] })).ok);
  assert.equal((await db().select().from(discCopies)).length, 3);
});

test("two people edit the same title or disc: the second save is refused, not lost", async () => {
  const [ada, ben] = [await person("staff"), await person("staff")];
  const alien = await listed("Alien");
  const before_ = (await readTitle(alien.slug))!;
  const facts = (over: Partial<TitleFacts>): TitleFacts => ({ name: "Alien", year: 1979, rating: "R", runtimeMinutes: 117, director: null, cast: [], genres: ["Drama"], label: null, synopsis: null, trailerUrl: null, releaseDate: null, comingSoon: false, ...over });
  const seen = before_.updatedAt.toISOString();
  setClockForTests("2027-02-01T16:10:00Z");
  const saves = await Promise.all([updateTitle(ada, before_.id, facts({ label: "Criterion" }), seen), updateTitle(ben, before_.id, facts({ label: "Arrow" }), seen, second.database)]);
  assert.equal(saves.filter((answer) => answer.ok).length, 1);
  assert.match(saves.find((answer) => !answer.ok)!.message, /Someone else changed this title/);
  const stamp = discStamp(before_.discs[0]!);
  const costs = await Promise.all([updateDisc(ada, { discId: alien.id, replacementCents: 1000, features: ["HDR10"], seen: stamp }), updateDisc(ben, { discId: alien.id, replacementCents: 2000, features: [], seen: stamp }, second.database)]);
  assert.equal(costs.filter((answer) => answer.ok).length, 1);

  const now_ = (await readTitle(alien.slug))!.updatedAt.toISOString();
  for (const [bad, why] of [[{ name: " " }, /name/], [{ trailerUrl: "javascript:alert(1)" }, /https/], [{ year: 12 }, /year/i], [{ releaseDate: "soon" }, /release/]] as const) assert.match((await updateTitle(ada, before_.id, facts(bad), now_)).message, why);
  setStaffSessionForTests(ada.id);
  assert.match((await updateTitleAction(null, fields({ titleId: before_.id, name: "Alien" })))!.message, /Someone else/, "a form without its stamp is refused");
});

test("starter data is confirmed once, for the disc and all its copies", async () => {
  const staff = await person("staff");
  const alien = await disc("Alien", { copies: 3 });
  assert.equal((await searchTitles("", "preview", 1)).total, 1);
  assert.ok((await confirmDisc(staff, alien.id)).ok);
  assert.deepEqual([(await db().select().from(discs))[0]!.previewData, (await db().select().from(discCopies)).some((copy) => copy.previewData)], [false, false]);
  assert.equal((await searchTitles("", "preview", 1)).total, 0);
  const again = await confirmDisc(staff, alien.id);
  assert.ok(again.ok && again.repeat);
  assert.equal((await audits("disc.confirmed")).length, 1);
});

test("the title list: lowest stock first, one format, low and empty filters, and a scanned code", async () => {
  const staff = await person("staff");
  const [full, one, none] = [await disc("Alien", { copies: 3 }), await disc("Brazil", { copies: 1, format: "DVD" }), await disc("Contact", { copies: 1 })];
  assert.ok((await moveCopy(staff, { copyId: none.copies[0]!.id, to: "lost", note: "gone" })).ok);
  const names = async (...args: Parameters<typeof searchTitles>) => (await searchTitles(...args)).rows.map((row) => row.name);
  assert.deepEqual(await names("", "all", 1), ["Alien", "Brazil", "Contact"]);
  assert.deepEqual(await names("", "all", 1, { lowFirst: true }), ["Contact", "Brazil", "Alien"]);
  assert.deepEqual(await names("", "all", 1, { format: "DVD" }), ["Brazil"]);
  assert.deepEqual(await names("", "low", 1), ["Brazil", "Contact"]);
  assert.deepEqual(await names("", "none-left", 1), ["Contact"]);
  assert.deepEqual(await names("%", "all", 1), [], "a percent sign is a letter, not a pattern");
  assert.equal(await titleOfCode(one.copies[0]!.code), one.slug);
  assert.equal((await codeLabels(full.slug, { codes: [], format: null })).length, 3);
  assert.equal((await codeLabels(none.slug, { codes: [], format: null })).length, 0, "no labels for lost copies");
  assert.equal((await codeLabels(full.slug, { codes: [one.copies[0]!.code], format: null })).length, 0, "only codes of this title");
});

test("discount codes: unique also at the same moment, limits, days, switch with undo", async () => {
  const [ada, ben] = [await person("staff"), await person("staff")];
  const wanted = { code: "spring-10", description: "", percentOff: 10, maxUses: 5, startsAt: null, endsAt: null };
  const made = await Promise.all([createCode(ada, wanted), createCode(ben, { ...wanted, code: " SPRING-10 " }, second.database)]);
  assert.equal(made.filter((answer) => answer.ok).length, 1);
  assert.match(made.find((answer) => !answer.ok)!.message, /exists already/);

  const read = async () => (await readCode("spring-10", 1))!.code;
  await db().update(discountCodes).set({ uses: 3 });
  const code = await read();
  const change = { codeId: code.id, description: "Film club", maxUses: 3, startsAt: null, endsAt: new Date("2027-03-01T06:00:00Z"), seen: codeStamp(code) };
  assert.match((await updateCode(ada, { ...change, maxUses: 2 })).message, /used 3 times/);
  assert.match((await updateCode(ada, { ...change, startsAt: new Date("2027-04-01T06:00:00Z") })).message, /last day/i);
  const saves = await Promise.all([updateCode(ada, change), updateCode(ben, { ...change, maxUses: 9 }, second.database)]);
  assert.equal(saves.filter((answer) => answer.ok).length, 1);
  assert.equal(shopDay(new Date((await read()).endsAt!.getTime() - 1)), "2027-02-28");

  setStaffSessionForTests(ada.id);
  const off = (await switchCodeAction(null, fields({ codeId: code.id, active: "no" })))!;
  assert.equal((await read()).active, false);
  assert.ok((await switchCodeAction(null, fields(off.undo!)))!.ok);
  assert.equal((await read()).active, true);
  assert.ok((await switchCode(ada, { codeId: code.id, active: true })).ok);
  assert.equal((await audits()).filter((row) => row.action === "code.on" || row.action === "code.off").length, 2);
});

test("the log: by person, box and copy, with the place it leads to, and words for every row", async () => {
  const [ada, ben] = [await person("staff"), await person("staff")];
  const alien = await disc("Alien", { copies: 2 });
  const member = await person();
  const box = await boxFor(member.id, [[alien], [await disc("Dune")]]);
  assert.ok((await packScan(ada, { boxId: box.id, code: box.lines[0]!.code })).ok);
  assert.ok((await moveCopy(ben, { copyId: alien.copies[1]!.id, to: "damaged", note: "cracked" })).ok);
  const look = async (over: Partial<LogFilter>) => (await readLog({ who: "", box: "", copy: "", area: "all", ...over }, 1)).rows;
  assert.equal((await look({})).length, 2);
  const [packed] = await look({ box: String(box.number) });
  assert.deepEqual([packed!.link!.href, packed!.member!.id, packed!.who], [`/staff/boxes/${box.number}`, member.id, ada.name]);
  assert.equal(logSentence(packed!.action, packed!.data), `Packed ${box.lines[0]!.code}`);
  assert.deepEqual((await look({ who: ben.id })).map((row) => logSentence(row.action, row.data)), [`${alien.copies[1]!.code}: available to damaged: "cracked"`]);
  assert.equal((await look({ copy: box.lines[0]!.code })).length, 1);
  assert.equal((await look({ who: "jobs" })).length, 0);
  assert.equal((await look({ area: "stock" }))[0]!.link!.href, `/staff/titles/${alien.slug}`);
  assert.equal((await look({ area: "other" })).length, 0);
  assert.equal(logSentence("box.new_thing", { box: 4 }), "box new thing, box 4");
});
