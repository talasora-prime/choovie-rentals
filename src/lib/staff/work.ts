// The open work that the staff menu counts. One short query, because it runs with every page.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { partlyBack } from "@/lib/rentals/arrivals";

export type OpenWork = { orders: number; checkIn: number; fees: number };

/** orders: boxes to pack and to ship. checkIn: packages on their way back. fees: to decide, or refused by the card. */
export async function readOpenWork(): Promise<OpenWork> {
  const [row] = await db().execute<{ orders: number; check_in: number; fees: number }>(sql`
    select count(*) filter (where b.status in ('ready', 'packed'))::int as orders,
      count(*) filter (where b.status = 'returning' and not ${partlyBack("b")})::int as check_in,
      (select count(*) from fees where status in ('pending', 'failed'))::int as fees
    from boxes b where b.status in ('ready', 'packed', 'returning')`);
  return { orders: row?.orders ?? 0, checkIn: row?.check_in ?? 0, fees: row?.fees ?? 0 };
}
