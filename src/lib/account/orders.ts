import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rentalOrders } from "@/db/schema";

export type MemberOrder = {
  id: string;
  kind: "rental";
  status: "placed";
  shipped: false;
  totalCents: number;
  createdAt: string;
};

/** Placed rental orders for this member. A placed order is not a shipment. */
export async function listMemberOrders(memberId: string): Promise<MemberOrder[]> {
  const rows = await db()
    .select({
      id: rentalOrders.id,
      totalCents: rentalOrders.totalCents,
      createdAt: rentalOrders.createdAt,
    })
    .from(rentalOrders)
    .where(eq(rentalOrders.memberId, memberId))
    .orderBy(desc(rentalOrders.createdAt));
  return rows.map((row) => ({
    id: row.id,
    kind: "rental",
    status: "placed",
    shipped: false,
    totalCents: row.totalCents,
    createdAt: row.createdAt.toISOString(),
  }));
}
