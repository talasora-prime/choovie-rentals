// When the first and the last disc of a return got here, read from the check-ins. A box with some discs back and others still out
// keeps its status "returning", but the discs that are missing are not on their way: their return date counts on.
import { eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { boxes } from "@/db/schema";
import type { Box } from "@/lib/staff/box-tx";
import { returnView, type ReturnView } from "./rules";

/**
 * The last check-in of a disc that really came back. `box` is the name of the boxes table in the query around it.
 * A free replacement keeps no check-in time of its own, so checkInDisc notes it in the activity log. For one from before that note,
 * the day the package was seen stands for it.
 */
const arrivalOf = (box: string) => {
  const b = sql.raw(box);
  return sql`coalesce(
    greatest(
      (select max(l.checked_in_at) from rental_order_lines l join rental_orders o on o.id = l.order_id where o.box_id = ${b}.id and o.status = 'placed' and l.condition in ('ok', 'damaged', 'damaged_reported')),
      (select max((a.data ->> 'arrivedAt')::timestamptz) from audit_log a where a.entity = 'box' and a.entity_id = ${b}.id::text and a.action = 'disc.checked_in' and a.data ? 'arrivedAt')),
    (select ${b}.return_scanned_at where exists (select 1 from disc_issues i join disc_copies c on c.id = i.replacement_copy_id where i.replacement_box_id = ${b}.id and i.status = 'closed' and c.status not in ('lost', 'sold'))))`;
};

export const lastArrival: SQL<Date | null> = arrivalOf("boxes").mapWith(boxes.returnScannedAt) as SQL<Date | null>;

/**
 * Some discs of the box are back, others are not, and USPS has not scanned a second package since. The same answer as returnView, but in SQL.
 * Always true or false: with no disc back the times can't be compared, and `not` of that unknown would hide the box from every list.
 */
export const partlyBack = (box = "boxes"): SQL => sql`(${sql.raw(box)}.status = 'returning' and coalesce(${sql.raw(box)}.return_scanned_at <= ${arrivalOf(box)}, false))`;

/** The return of a box that is locked in this transaction. */
export async function returnsOf(tx: Pick<Tx, "select">, box: Box, at: Date): Promise<ReturnView & { lastArrivalAt: Date | null }> {
  const [row] = await tx.select({ lastArrivalAt: lastArrival }).from(boxes).where(eq(boxes.id, box.id));
  const lastArrivalAt = row?.lastArrivalAt ?? null;
  return { ...returnView({ ...box, lastArrivalAt }, at), lastArrivalAt };
}
