import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { catalogDemoRows, type CatalogDemoRow } from "../lib/catalog-demo-data";
import { requireDisposableTarget } from "../../tests/disposable-target";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const membershipFile = "drizzle/0007_catalog_demo_membership.sql";
const baseFiles = [
  "drizzle/0000_init.sql",
  "drizzle/0001_black_wrecker.sql",
  "drizzle/0002_rental_orders.sql",
  "drizzle/0003_stripe_events.sql",
  "drizzle/0004_priority_shipping.sql",
  "drizzle/0005_checkout_snapshot.sql",
  "drizzle/0006_password_reset_delivery.sql",
];
const breakpoint = "--> statement-breakpoint";
const customSynopsis = "Custom synopsis that the migration must keep.";

const comingSoonSlugs = [
  "mutiny",
  "ice-cream-man",
  "coyote-vs-acme",
  "the-uprising",
  "practical-magic-2",
  "little-nicky",
  "funny-farm-spies-like-us",
  "last-man-standing-the-last-boyscout",
] as const;

const datedReleases = [
  ["little-nicky", "2000-11-10"],
  ["funny-farm-spies-like-us", "2010-07-06"],
  ["last-man-standing-the-last-boyscout", "2010-07-06"],
] as const;

const emptyStock = { titles: 0, discs: 0, plans: 0, users: 0, subscriptions: 0 };

const catalogDemoUrl = process.env.CATALOG_DEMO_TEST_DATABASE_URL;
const catalogDemoConfigured = typeof catalogDemoUrl === "string" && catalogDemoUrl.trim() !== "";

class RollbackCatalogDemo extends Error {
  constructor() {
    super("rollback catalog demo preservation");
    this.name = "RollbackCatalogDemo";
  }
}

type FrozenTitle = CatalogDemoRow;

type FrozenCatalog = {
  count: number;
  comingSoon: string[];
  dated: { slug: string; releaseDate: string }[];
  rows: FrozenTitle[];
};

type TitleRow = {
  id: string;
  slug: string;
  name: string;
  year: number | null;
  synopsis: string | null;
  rating: string | null;
  coming_soon: boolean;
  release_date: Date | string | null;
  release_at: string | null;
};

type Stock = { titles: number; discs: number; plans: number; users: number; subscriptions: number };

type DiscRow = { id: string; title_id: string };

type InsertOverrides = {
  comingSoon?: boolean;
  releaseDate?: string | null;
  name?: string;
  year?: number | null;
  synopsis?: string | null;
  rating?: string | null;
};

function uuidFor(slug: string): string {
  const hex = createHash("sha256").update(`catalog-demo:${slug}`).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function clock(value: Date, utc: boolean): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  const year = utc ? value.getUTCFullYear() : value.getFullYear();
  const month = (utc ? value.getUTCMonth() : value.getMonth()) + 1;
  const date = utc ? value.getUTCDate() : value.getDate();
  const hours = utc ? value.getUTCHours() : value.getHours();
  const minutes = utc ? value.getUTCMinutes() : value.getMinutes();
  const seconds = utc ? value.getUTCSeconds() : value.getSeconds();
  const ms = utc ? value.getUTCMilliseconds() : value.getMilliseconds();
  return `${year}-${pad(month)}-${pad(date)} ${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${String(ms).padStart(3, "0")}`;
}

function isCalendarMidnight(value: unknown, day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const midnight = `${day} 00:00:00.000`;
    return clock(value, true) === midnight || clock(value, false) === midnight;
  }
  if (typeof value !== "string") return false;
  const text = value.trim();
  if (text === day || text === `${day} 00:00:00` || text === `${day}T00:00:00.000Z` || text === `${day}T00:00:00Z`) return true;
  return new RegExp(`^${day}[ T]00:00:00(?:\\.0+)?(?:Z|[+-]00(?::?00)?)?$`).test(text);
}

function selfCheckCalendarMidnight() {
  const local = new Date(2000, 10, 10, 0, 0, 0, 0);
  if (!isCalendarMidnight(local, "2000-11-10")) throw new Error("local midnight was rejected");
  if (!isCalendarMidnight(new Date("2010-07-06T00:00:00.000Z"), "2010-07-06")) throw new Error("utc midnight was rejected");
  if (!isCalendarMidnight("2000-11-10 00:00:00", "2000-11-10")) throw new Error("timestamp text was rejected");
  if (isCalendarMidnight("2000-11-10 00:00:01", "2000-11-10")) throw new Error("non-midnight was accepted");
  if (isCalendarMidnight(null, "2000-11-10")) throw new Error("null was accepted");
}

selfCheckCalendarMidnight();

function frozenCatalog(): FrozenCatalog {
  const comingSoon = new Set<string>(comingSoonSlugs);
  const rows = catalogDemoRows.map((row) => ({ ...row, genres: [...row.genres] }));
  const dated = rows.flatMap((row) => (row.releaseDate ? [{ slug: row.slug, releaseDate: row.releaseDate }] : []));
  expect(rows).toHaveLength(20);
  expect(rows.filter((row) => row.comingSoon).map((row) => row.slug)).toEqual([...comingSoonSlugs]);
  expect(dated).toEqual(datedReleases.map(([slug, releaseDate]) => ({ slug, releaseDate })));
  expect(new Set(rows.map((row) => row.slug)).size).toBe(20);
  for (const row of rows) {
    expect(row.kind).toBe("movie");
    const listed = datedReleases.find(([slug]) => slug === row.slug);
    if (listed) {
      expect(row.comingSoon).toBe(true);
      expect(row.releaseDate).toBe(listed[1]);
    } else {
      expect(row.releaseDate).toBeNull();
      expect(row.comingSoon).toBe(comingSoon.has(row.slug));
    }
  }
  return { count: rows.length, comingSoon: [...comingSoonSlugs], dated, rows };
}

function proposalFor(catalog: FrozenCatalog, slug: string): FrozenTitle {
  const row = catalog.rows.find((item) => item.slug === slug);
  if (!row) throw new Error(`Frozen catalog has no ${slug} row.`);
  return row;
}

function expectCalendarMidnight(row: TitleRow, day: string) {
  expect(row.release_at, row.slug).toBe(`${day} 00:00:00`);
  expect(isCalendarMidnight(row.release_at, day), row.slug).toBe(true);
  expect(isCalendarMidnight(row.release_date, day), row.slug).toBe(true);
}

function expectNullRelease(row: TitleRow) {
  expect(row.release_date, row.slug).toBeNull();
  expect(row.release_at, row.slug).toBeNull();
}

function expectMembership(rows: TitleRow[], catalog: FrozenCatalog) {
  expect(rows).toHaveLength(catalog.count);
  const found = new Map(rows.map((row) => [row.slug, row]));
  const dated = new Map(catalog.dated.map((item) => [item.slug, item.releaseDate]));
  for (const proposal of catalog.rows) {
    const row = found.get(proposal.slug);
    expect(row, proposal.slug).toBeDefined();
    if (!row) continue;
    expect(row.coming_soon, proposal.slug).toBe(proposal.comingSoon);
    const day = dated.get(proposal.slug) ?? null;
    if (day) expectCalendarMidnight(row, day);
    else expectNullRelease(row);
  }
  expect(rows.filter((row) => row.coming_soon).map((row) => row.slug).sort()).toEqual([...comingSoonSlugs].sort());
  expect(rows.filter((row) => row.release_at !== null)).toHaveLength(datedReleases.length);
}

function expectSameTitles(before: TitleRow[], after: TitleRow[]) {
  expect(after.map(identity)).toEqual(before.map(identity));
}

function identity(row: TitleRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    year: row.year,
    synopsis: row.synopsis,
    rating: row.rating,
    coming_soon: row.coming_soon,
    release_at: row.release_at,
  };
}

// Drizzle separates statements with this marker. A semicolon split would cut dollar-quoted bodies.
async function execFile(sql: { unsafe(query: string): Promise<unknown> }, relativePath: string) {
  const absolute = path.join(repoRoot, relativePath);
  if (!fs.existsSync(absolute)) throw new Error(`The migration file is missing: ${relativePath}`);
  const parts = fs.readFileSync(absolute, "utf8").split(breakpoint);
  for (const part of parts) {
    const statement = part.trim();
    if (statement.length === 0) continue;
    try {
      await sql.unsafe(statement);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${relativePath} failed: ${message}\n${statement.slice(0, 160)}`);
    }
  }
}

async function ensureBaseSchema(sql: postgres.Sql) {
  const [existing] = await sql<{ name: string | null }[]>`select to_regclass('public.titles')::text as name`;
  // CREATE in 0000-0006 is not repeatable. An empty database runs them once.
  if (existing?.name) return;
  for (const file of baseFiles) await execFile(sql, file);
}

async function applyMembership(sql: postgres.TransactionSql) {
  await execFile(sql, membershipFile);
}

async function titles(sql: postgres.TransactionSql): Promise<TitleRow[]> {
  return sql<TitleRow[]>`
    select id::text as id, slug, name, year, synopsis, rating, coming_soon, release_date,
           to_char(release_date, 'YYYY-MM-DD HH24:MI:SS') as release_at
    from titles
    order by slug
  `;
}

async function stock(sql: postgres.TransactionSql): Promise<Stock> {
  const [row] = await sql<Stock[]>`
    select
      (select count(*)::int from titles) as titles,
      (select count(*)::int from discs) as discs,
      (select count(*)::int from plans) as plans,
      (select count(*)::int from users) as users,
      (select count(*)::int from subscriptions) as subscriptions
  `;
  if (!row) throw new Error("Stock query returned no row.");
  return row;
}

async function discRows(sql: postgres.TransactionSql): Promise<DiscRow[]> {
  return sql<DiscRow[]>`select id::text as id, title_id::text as title_id from discs order by id::text`;
}

function releaseLiteral(sql: postgres.TransactionSql, value: string | null) {
  if (value === null) return sql`null`;
  // A bound ::timestamp is reserialized through Date and the process zone shifts midnight.
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) throw new Error("release date literal was rejected");
  return sql.unsafe(`timestamp '${value}'`);
}

async function insertTitle(sql: postgres.TransactionSql, proposal: FrozenTitle, overrides: InsertOverrides = {}) {
  const id = uuidFor(proposal.slug);
  const releaseDate = overrides.releaseDate === undefined ? null : overrides.releaseDate;
  await sql`
    insert into titles (id, slug, name, kind, year, synopsis, rating, genres, coming_soon, release_date)
    values (
      ${id}::uuid,
      ${proposal.slug},
      ${overrides.name === undefined ? proposal.name : overrides.name},
      'movie',
      ${overrides.year === undefined ? proposal.year : overrides.year},
      ${overrides.synopsis === undefined ? proposal.synopsis : overrides.synopsis},
      ${overrides.rating === undefined ? proposal.rating : overrides.rating},
      ${sql.array([...proposal.genres])}::text[],
      ${overrides.comingSoon ?? false},
      ${releaseLiteral(sql, releaseDate)}
    )
  `;
  return id;
}

async function insertDisc(sql: postgres.TransactionSql, titleId: string, slug: string) {
  const id = uuidFor(`disc:${slug}`);
  await sql`
    insert into discs (id, title_id, format, copies)
    values (${id}::uuid, ${titleId}::uuid, ${"DVD"}::disc_format, 1)
  `;
  return id;
}

async function insertConflicts(sql: postgres.TransactionSql, catalog: FrozenCatalog) {
  const littleNicky = await insertTitle(sql, proposalFor(catalog, "little-nicky"), {
    comingSoon: true,
    releaseDate: "1999-01-01 00:00:00",
  });
  const coyote = await insertTitle(sql, proposalFor(catalog, "coyote-vs-acme"), {
    comingSoon: false,
    releaseDate: "2024-01-01 00:00:00",
  });
  return { littleNicky, coyote };
}

function expectConflicts(rows: TitleRow[], ids: { littleNicky: string; coyote: string }) {
  const found = new Map(rows.map((row) => [row.slug, row]));
  const littleNicky = found.get("little-nicky");
  const coyote = found.get("coyote-vs-acme");
  expect(littleNicky).toBeDefined();
  expect(coyote).toBeDefined();
  if (!littleNicky || !coyote) return;
  expect(littleNicky.id).toBe(ids.littleNicky);
  expect(littleNicky.coming_soon).toBe(true);
  expectCalendarMidnight(littleNicky, "1999-01-01");
  expect(coyote.id).toBe(ids.coyote);
  expect(coyote.coming_soon).toBe(false);
  expectCalendarMidnight(coyote, "2024-01-01");
  expect(rows.filter((row) => row.slug === "little-nicky" || row.slug === "coyote-vs-acme")).toHaveLength(2);
}

async function withCatalogDemo(run: (sql: postgres.TransactionSql, catalog: FrozenCatalog) => Promise<void>) {
  const url = process.env.CATALOG_DEMO_TEST_DATABASE_URL;
  if (typeof url !== "string" || url.trim() === "") return;
  const accepted = requireDisposableTarget(url);
  if (!fs.existsSync(path.join(repoRoot, membershipFile))) {
    throw new Error(`The migration file is missing: ${membershipFile}`);
  }
  const catalog = frozenCatalog();
  const sql = postgres(accepted, { max: 1, connect_timeout: 5, onnotice() {} });
  try {
    await ensureBaseSchema(sql);
    try {
      // Throw so the driver rolls back rows this test inserted. Do not drop the database.
      await sql.begin(async (tx) => {
        await run(tx, catalog);
        throw new RollbackCatalogDemo();
      });
    } catch (error) {
      if (!(error instanceof RollbackCatalogDemo)) throw error;
    }
  } finally {
    await sql.end({ timeout: 1 });
  }
}

describe("catalog demo preservation", { concurrent: false }, () => {
  it.skipIf(!catalogDemoConfigured)("fresh empty schema inserts twenty titles, eight coming soon rows, and three midnight dates, then keeps ids", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      expect(await stock(sql)).toEqual(emptyStock);
      await applyMembership(sql);
      const first = await titles(sql);
      expectMembership(first, catalog);
      expect(await stock(sql)).toEqual({ ...emptyStock, titles: 20 });
      await applyMembership(sql);
      expectSameTitles(first, await titles(sql));
      expect(await stock(sql)).toEqual({ ...emptyStock, titles: 20 });
    });
  });

  it.skipIf(!catalogDemoConfigured)("legacy defaults keep chosen uuids and the made disc while applying coming soon and the three dates", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      let madeId = "";
      for (const proposal of catalog.rows) {
        const id = await insertTitle(sql, proposal, { comingSoon: false, releaseDate: null });
        if (proposal.slug === "made") madeId = id;
      }
      const discId = await insertDisc(sql, madeId, "made");
      await applyMembership(sql);
      const first = await titles(sql);
      expectMembership(first, catalog);
      for (const row of first) expect(row.id, row.slug).toBe(uuidFor(row.slug));
      expect(await discRows(sql)).toEqual([{ id: discId, title_id: madeId }]);
      await applyMembership(sql);
      expectSameTitles(first, await titles(sql));
      expect(await discRows(sql)).toEqual([{ id: discId, title_id: madeId }]);
    });
  });

  it.skipIf(!catalogDemoConfigured)("partial made and mutiny rows keep their uuids and mutiny becomes coming soon with a null date", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      const madeId = await insertTitle(sql, proposalFor(catalog, "made"), { comingSoon: false, releaseDate: null });
      const mutinyId = await insertTitle(sql, proposalFor(catalog, "mutiny"), { comingSoon: false, releaseDate: null });
      await applyMembership(sql);
      const rows = await titles(sql);
      expect(rows).toHaveLength(20);
      const found = new Map(rows.map((row) => [row.slug, row]));
      expect(found.get("made")?.id).toBe(madeId);
      const mutiny = found.get("mutiny");
      expect(mutiny?.id).toBe(mutinyId);
      expect(mutiny?.coming_soon).toBe(true);
      if (mutiny) expectNullRelease(mutiny);
    });
  });

  it.skipIf(!catalogDemoConfigured)("cannot repair conflicts by deleting or replacing the id", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      const ids = await insertConflicts(sql, catalog);
      await applyMembership(sql);
      const rows = await titles(sql);
      expect(rows).toHaveLength(20);
      expectConflicts(rows, ids);
    });
  });

  it.skipIf(!catalogDemoConfigured)("richer ice-cream-man keeps its custom name, year, and synopsis", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      const id = await insertTitle(sql, proposalFor(catalog, "ice-cream-man"), {
        comingSoon: false,
        releaseDate: null,
        name: "Custom Ice",
        year: 1999,
        synopsis: customSynopsis,
      });
      await applyMembership(sql);
      const rows = await titles(sql);
      expect(rows).toHaveLength(20);
      const row = rows.find((item) => item.slug === "ice-cream-man");
      expect(row?.id).toBe(id);
      expect(row?.name).toBe("Custom Ice");
      expect(row?.year).toBe(1999);
      expect(row?.synopsis).toBe(customSynopsis);
      expect(row?.coming_soon).toBe(true);
      if (row) expectNullRelease(row);
    });
  });

  it.skipIf(!catalogDemoConfigured)("unrelated not-in-demo stays and practical-magic-2 keeps rating R", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      const outsiderId = uuidFor("not-in-demo");
      await sql`
        insert into titles (id, slug, name, kind, coming_soon, release_date)
        values (${outsiderId}::uuid, 'not-in-demo', 'Not In Demo', 'movie', false, null)
      `;
      const magicId = await insertTitle(sql, proposalFor(catalog, "practical-magic-2"), {
        comingSoon: true,
        releaseDate: null,
        rating: "R",
      });
      await applyMembership(sql);
      const rows = await titles(sql);
      expect(rows).toHaveLength(21);
      const outsider = rows.find((row) => row.slug === "not-in-demo");
      const magic = rows.find((row) => row.slug === "practical-magic-2");
      expect(rows.filter((row) => row.slug === "not-in-demo")).toHaveLength(1);
      expect(outsider?.id).toBe(outsiderId);
      expect(outsider?.name).toBe("Not In Demo");
      expect(outsider?.coming_soon).toBe(false);
      if (outsider) expectNullRelease(outsider);
      expect(magic?.id).toBe(magicId);
      expect(magic?.rating).toBe("R");
      expect(magic?.coming_soon).toBe(true);
    });
  });

  it.skipIf(!catalogDemoConfigured)("second application does not add titles or discs and does not change preserved conflict values", async () => {
    await withCatalogDemo(async (sql, catalog) => {
      const ids = await insertConflicts(sql, catalog);
      const madeId = await insertTitle(sql, proposalFor(catalog, "made"), { comingSoon: false, releaseDate: null });
      const discId = await insertDisc(sql, madeId, "made");
      await applyMembership(sql);
      const first = await titles(sql);
      const firstDiscs = await discRows(sql);
      const firstStock = await stock(sql);
      expect(first).toHaveLength(20);
      expectConflicts(first, ids);
      expect(firstDiscs).toEqual([{ id: discId, title_id: madeId }]);
      await applyMembership(sql);
      const second = await titles(sql);
      expect(second).toHaveLength(first.length);
      expect(await discRows(sql)).toEqual(firstDiscs);
      expect(await stock(sql)).toEqual(firstStock);
      expectConflicts(second, ids);
      expectSameTitles(first, second);
    });
  });
});
