import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { cartLines, discCopies, discs, queueItems, titles } from "@/db/schema";
import { isOut } from "@/lib/catalog/release";
import type { DiscFormat } from "@/lib/catalog/types";
import { readDiscs, type DiscView } from "./discs";

/** Discs on the shelf now that the member hasn't picked, so an order can always be completed. One disc for each title, in the format they like if that is there. */
export async function discsOnShelf(memberId: string, limit = 12, liked: DiscFormat | null = null): Promise<DiscView[]> {
  const rows = await db()
    .selectDistinctOn([titles.popularity, titles.id], { discId: discs.id })
    .from(discs)
    .innerJoin(titles, eq(titles.id, discs.titleId))
    .where(
      and(
        eq(titles.hidden, false),
        isOut(),
        sql`exists (select 1 from ${discCopies} where ${discCopies.discId} = ${discs.id} and ${discCopies.status} = 'available')`,
        sql`not exists (select 1 from ${queueItems} q join ${discs} d on d.id = q.disc_id where q.user_id = ${memberId} and d.title_id = ${titles.id})`,
        sql`not exists (select 1 from ${cartLines} c where c.member_id = ${memberId} and c.slug = ${titles.slug})`,
      ),
    )
    .orderBy(desc(titles.popularity), titles.id, sql`${discs.format}::text is distinct from ${liked}`, sql`array_position(array['4K UHD', 'Blu-Ray', 'Blu-Ray + Blu-Ray 3D', 'DVD'], ${discs.format}::text)`)
    .limit(limit);
  const ids = rows.map((row) => row.discId);
  const found = await readDiscs(ids);
  return ids.flatMap((id) => found.get(id) ?? []);
}
