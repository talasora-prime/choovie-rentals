// Every staff page and every staff action, found on disk: signed out and members get the normal 404, staff get in.
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { join, relative, sep } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import { setClockForTests } from "../../src/lib/clock";
import { requireStaff, setStaffSessionForTests } from "../../src/lib/staff/access";
import { setActionHeadersForTests } from "../../src/lib/staff/guard";
import { boxFor, disc, emptyEverything, finish, migrateTestDatabase, person } from "./fixtures";

// Node cannot read style sheets. They do not matter here.
registerHooks({ load: (url, context, next) => (url.endsWith(".css") ? { format: "module", source: "export default {}", shortCircuit: true } : next(url, context)) });

const STAFF = join(process.cwd(), "src/app/staff");
const files = async (name: RegExp) =>
  (await readdir(STAFF, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile() && name.test(entry.name)).map((entry) => join(entry.parentPath, entry.name)).sort();
const load = async (file: string) => (await import(pathToFileURL(file).href)) as Record<string, unknown>;
const is404 = (error: unknown) => (error as { digest?: string } | null)?.digest === "NEXT_HTTP_ERROR_FALLBACK;404";

type Setup = { params: Record<string, string>; people: Record<"signedOut" | "member" | "gone" | "staff" | "admin", string | null> };
let setup: Setup;

before(migrateTestDatabase);
beforeEach(async () => {
  await emptyEverything();
  setActionHeadersForTests(new Headers({ origin: "http://localhost", host: "localhost" }));
  setClockForTests("2027-02-01T16:00:00Z");
  const member = await person();
  const film = await disc("Alien", { copies: 2 });
  const box = await boxFor(member.id, [[film]]);
  setup = {
    params: { number: String(box.number), slug: film.slug, id: member.id, code: "20OFF" },
    people: { signedOut: null, member: member.id, gone: "00000000-0000-4000-8000-000000000000", staff: (await person("staff")).id, admin: (await person("admin")).id },
  };
});
after(async () => {
  setStaffSessionForTests(undefined);
  setActionHeadersForTests(undefined);
  await finish();
});

const outcome = async (run: () => unknown) => {
  try {
    await run();
    return "in";
  } catch (error) {
    if (is404(error)) return "404";
    // A redirect after the check is fine, a crash is not.
    if (String((error as { digest?: string }).digest ?? "").startsWith("NEXT_REDIRECT")) return "in";
    throw error;
  }
};

test("every staff page and the layout", async () => {
  const pages = await files(/^(page|layout)\.tsx$/);
  assert.ok(pages.length >= 3);
  for (const file of pages) {
    const page = (await load(file)).default as (props: object) => unknown;
    const props = { params: Promise.resolve(setup.params), searchParams: Promise.resolve({}), children: null };
    const name = relative(STAFF, file);
    for (const who of ["signedOut", "member", "gone"] as const) {
      setStaffSessionForTests(setup.people[who]);
      assert.equal(await outcome(() => page(props)), "404", `${name} as ${who}`);
    }
    // An id in the address can be of another kind than the one in the test, so "not found" is also right for detail pages.
    setStaffSessionForTests(setup.people.staff);
    if (!/\[(id|code)\]/.test(name)) assert.equal(await outcome(() => page(props)), "in", `${name} as staff`);
  }
});

test("every staff action", async () => {
  const modules = await files(/\.ts$/);
  let checked = 0;
  for (const file of modules) {
    for (const [name, action] of Object.entries(await load(file))) {
      if (typeof action !== "function") continue;
      checked += 1;
      const what = `${relative(STAFF, file).split(sep).join("/")} ${name}`;
      const isScan = action.length === 2 && (name === "packAction" || name === "checkInAction");
      const call = () => (isScan ? action("CH-22222", "ok") : action(null, new FormData()));
      for (const who of ["signedOut", "member", "gone"] as const) {
        setStaffSessionForTests(setup.people[who]);
        assert.equal(await outcome(call), "404", `${what} as ${who}`);
      }
      const forAdmins = name === "runDailyAction";
      setStaffSessionForTests(setup.people.staff);
      assert.equal(await outcome(call), forAdmins ? "404" : "in", `${what} as staff`);
      setStaffSessionForTests(setup.people.admin);
      assert.equal(await outcome(call), "in", `${what} as admin`);
    }
  }
  assert.ok(checked >= 25, `${checked} actions`);
});

test("the role is read from the database each time", async () => {
  const { db } = await import("../../src/db");
  const { users } = await import("../../src/db/schema");
  const { eq } = await import("drizzle-orm");
  setStaffSessionForTests(setup.people.staff);
  assert.equal((await requireStaff()).role, "staff");
  await db().update(users).set({ role: "member" }).where(eq(users.id, setup.people.staff!));
  await assert.rejects(requireStaff(), is404);
});
