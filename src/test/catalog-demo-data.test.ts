import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { catalogDemoRows, catalogDemoSlugs, summarizeCatalogDemo, type CatalogDemoStoredRow } from "@/lib/catalog-demo-data";

const sqlPath = path.resolve(import.meta.dirname, "../../drizzle/0007_catalog_demo_membership.sql");
const sourcePath = path.resolve(import.meta.dirname, "../lib/catalog-demo-data.ts");

function stored(slug: string, overrides: Partial<Omit<CatalogDemoStoredRow, "slug">> = {}): CatalogDemoStoredRow {
  const row = catalogDemoRows.find((item) => item.slug === slug);
  if (!row) throw new Error(`missing frozen row ${slug}`);
  return {
    slug: row.slug,
    name: row.name,
    year: row.year,
    synopsis: row.synopsis,
    rating: row.rating,
    genres: [...row.genres],
    comingSoon: row.comingSoon,
    releaseDateText: row.releaseDate ? `${row.releaseDate} 00:00:00` : null,
    ...overrides,
  };
}

describe("catalog demo migration sql", () => {
  const sql = fs.readFileSync(sqlPath, "utf8");

  it("contains every frozen slug and the three release dates", () => {
    expect(catalogDemoRows).toHaveLength(20);
    expect(catalogDemoSlugs).toEqual(catalogDemoRows.map((row) => row.slug));
    for (const slug of catalogDemoSlugs) expect(sql).toContain(slug);
    for (const row of catalogDemoRows) expect(sql).toContain(row.synopsis);
    expect(sql).toContain("timestamp '2000-11-10 00:00:00'");
    expect(sql.match(/timestamp '2010-07-06 00:00:00'/g)).toHaveLength(2);
    expect(sql).toContain("boss\u2019s");
    expect(sql).toContain("man\u2019s");
    expect(sql).toContain("darkness\u2019s");
  });

  it("does not drop, truncate, delete, alter, or insert discs", () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bDELETE\b/i);
    expect(sql).not.toMatch(/\bALTER\b/i);
    expect(sql).not.toMatch(/INSERT\s+INTO\s+discs/i);
    expect(fs.readFileSync(sourcePath, "utf8")).not.toMatch(/from ["'][^"']*\/catalog["']/);
  });
});

describe("summarizeCatalogDemo", () => {
  it("counts a full match, a missing slug, a conflict, a richer row, and an unrelated title", () => {
    const rows = catalogDemoRows.map((row) => stored(row.slug));
    expect(summarizeCatalogDemo(rows)).toEqual({
      scopedPresent: 20,
      scopedMissing: 0,
      comingSoon: 8,
      dated: 3,
      conflicts: 0,
      richer: 0,
      unrelated: 0,
    });
    const partial = rows.flatMap((row) => {
      if (row.slug === "mutiny") return [];
      if (row.slug === "little-nicky") return [stored("little-nicky", { comingSoon: false })];
      if (row.slug === "made") return [stored("made", { name: "Other name" })];
      return [row];
    });
    partial.push({ ...stored("made"), slug: "not-in-demo", name: "Elsewhere" });
    expect(summarizeCatalogDemo(partial)).toMatchObject({
      scopedPresent: 19,
      scopedMissing: 1,
      conflicts: 1,
      richer: 1,
      unrelated: 1,
    });
  });
});
