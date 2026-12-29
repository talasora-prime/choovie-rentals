import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { POST as daily } from "../../src/app/api/jobs/daily/route";
import { POST as emails } from "../../src/app/api/jobs/emails/route";
import { POST as server } from "../../src/app/api/jobs/server/route";
import { db } from "../../src/db";
import { emailOutbox, jobRuns, users } from "../../src/db/schema";
import { authenticate } from "../../src/lib/auth/users";
import { setClockForTests } from "../../src/lib/clock";
import { queueEmail } from "../../src/lib/outbox";
import { readServerState } from "../../src/lib/staff/server-check";
import { audits, emptyEverything, finish, migrateTestDatabase, person } from "./fixtures";

const run = promisify(execFile);
const SECRET = "a-long-secret-for-the-tests";
const call = (header?: string) => new Request("http://localhost/api/jobs/daily", { method: "POST", headers: header ? { authorization: header } : {} });

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setClockForTests("2027-02-01T16:00:00Z");
  process.env.JOBS_SECRET = SECRET;
});
afterEach(() => {
  delete process.env.JOBS_SECRET;
});
after(finish);

test("the job routes answer 404 without the right secret, and always when no secret is set", async () => {
  for (const route of [daily, emails, server]) {
    for (const header of [undefined, "", "Bearer", "Bearer ", `Bearer ${SECRET}x`, `Bearer ${SECRET.slice(1)}`, `Basic ${SECRET}`, SECRET, "Bearer undefined"]) {
      const answer = await route(call(header));
      assert.equal(answer.status, 404, String(header));
      assert.deepEqual(await answer.json(), { error: "Not found" });
    }
    for (const unset of [undefined, "", "  "]) {
      if (unset === undefined) delete process.env.JOBS_SECRET;
      else process.env.JOBS_SECRET = unset;
      for (const header of [undefined, "Bearer ", "Bearer undefined", `Bearer ${SECRET}`]) assert.equal((await route(call(header))).status, 404);
    }
    process.env.JOBS_SECRET = SECRET;
  }
  assert.equal((await db().select().from(jobRuns)).length, 0);
});

test("with the secret they run, save the run and answer with counts only", async () => {
  const member = await person();
  await queueEmail(db(), { kind: "welcome", to: member.email, memberId: member.id, dedupeKey: "welcome:1" });
  const answer = await emails(call(`Bearer ${SECRET}`));
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { ran: true, result: { held: 1, sent: 0, retry: 0, failed: 0, searchTitles: 0 } });
  await emails(call(`Bearer ${SECRET}`));
  assert.equal((await db().select().from(jobRuns)).length, 1, "a run with nothing to do is not saved");
  const body = await (await daily(call(`Bearer ${SECRET}`))).text();
  assert.match(body, /"reminders":0/);
  assert.doesNotMatch(body, /@|Person/);
  assert.equal((await db().select().from(emailOutbox))[0]!.status, "held");
});

test("the server check keeps one row a day, and staff see when it stops", async () => {
  const send = (body: string) => server(new Request("http://localhost/api/jobs/server", { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body }));
  assert.deepEqual(await readServerState(), { problems: [], silent: false, at: null });
  assert.deepEqual(await (await send('{"problems":["the disk is 91% full","  "]}')).json(), { ran: true, result: { problems: 1 } });
  assert.deepEqual((await readServerState()).problems, ["the disk is 91% full"]);
  setClockForTests("2027-02-01T16:10:00Z");
  for (const body of ['{"problems":[]}', '{"problems":"x"}', "not json", "null"]) assert.equal((await send(body)).status, 200);
  assert.deepEqual(await readServerState(), { problems: [], silent: false, at: new Date("2027-02-01T16:10:00Z") });
  assert.equal((await db().select().from(jobRuns)).length, 1);
  setClockForTests("2027-02-01T17:11:00Z");
  assert.equal((await readServerState()).silent, true);
  setClockForTests("2027-02-02T17:11:00Z");
  await send('{"problems":[]}');
  assert.equal((await db().select().from(jobRuns)).length, 2);
  assert.equal((await readServerState()).silent, false);
});

const script = (name: string, ...args: string[]) => run(process.execPath, ["--import", "tsx", `scripts/${name}.ts`, ...args], { env: process.env });

test("npm run jobs does the same from a shell", async () => {
  assert.match((await script("jobs", "emails")).stdout, /"ran":true/);
  assert.match((await script("jobs", "daily")).stdout, /"plansRenewed":0/);
  await assert.rejects(script("jobs", "everything"), /daily\|emails/);
});

test("make-staff writes the password to a private file and never prints it", async () => {
  const folder = await mkdtemp(join(tmpdir(), "make-staff-"));
  try {
    const out = join(folder, "ada.txt");
    const made = await script("make-staff", "Ada@Example.com", "--admin", "--name", "Ada", "--out", out);
    const [email, password] = (await readFile(out, "utf8")).trim().split("\n");
    assert.equal(email, "ada@example.com");
    assert.match(password!, /^[A-Za-z0-9]{28}$/);
    assert.equal((await stat(out)).mode & 0o777, 0o600);
    assert.ok(!`${made.stdout}${made.stderr}`.includes(password!));
    const account = await authenticate("ada@example.com", password!);
    assert.equal(account?.role, "admin");
    assert.equal((await audits("staff.made")).length, 1);

    await assert.rejects(script("make-staff", "ada@example.com", "--out", out), /EEXIST/, "never overwrites a file");
    assert.ok(await authenticate("ada@example.com", password!));

    const member = await person();
    await script("make-staff", member.email);
    const [promoted] = await db().select().from(users).where(eq(users.id, member.id));
    assert.deepEqual([promoted!.role, promoted!.passwordHash], ["staff", member.passwordHash]);
    await assert.rejects(script("make-staff", "new@example.com"), /needs --out/);
    await assert.rejects(script("make-staff", "not-an-email", "--out", join(folder, "x")), /email address like/);
    await assert.rejects(script("make-staff"), /Use:/);
  } finally {
    await rm(folder, { recursive: true });
  }
});
