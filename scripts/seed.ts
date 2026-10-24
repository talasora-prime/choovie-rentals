// Seeds Postgres with the three plans and the sample catalog: npm run db:seed
// Run `npm run db:migrate` first so the tables exist.
import { db } from "../src/db";
import { discs, plans as plansTable, titles as titlesTable } from "../src/db/schema";
import { titles } from "../src/lib/catalog";
import { plans } from "../src/lib/plans";

async function main() {
  const database = db();

  for (const p of plans) {
    await database
      .insert(plansTable)
      .values({
        slug: p.slug,
        name: p.name,
        priceCents: p.priceCents,
        discsPerMonth: p.discsPerMonth,
        atATime: p.atATime,
        ordersPerMonth: p.ordersPerMonth,
        popular: p.popular ?? false,
      })
      .onConflictDoNothing();
  }

  for (const t of titles) {
    const [row] = await database
      .insert(titlesTable)
      .values({
        slug: t.slug,
        name: t.name,
        kind: t.kind,
        year: t.year,
        synopsis: t.synopsis,
        rating: t.rating,
        genres: t.genres,
        comingSoon: t.comingSoon === true,
        releaseDate: t.releaseDate ? new Date(`${t.releaseDate}T00:00:00.000Z`) : null,
      })
      // Existing slugs stay as they are. This does not refresh coming_soon or release_date.
      .onConflictDoNothing()
      .returning({ id: titlesTable.id });
    if (row && t.formats.length > 0) {
      await database.insert(discs).values(t.formats.map((format) => ({ titleId: row.id, format })));
    }
  }

  console.log(`Seeded ${plans.length} plans and ${titles.length} titles.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
