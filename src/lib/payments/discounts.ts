import { and, eq, sql } from "drizzle-orm";
import { db, type DbOrTx, type Tx } from "@/db";
import { discountCodes, discountRedemptions } from "@/db/schema";
import { tryCode } from "@/lib/auth/limits";
import { now } from "@/lib/clock";
import type { Plan } from "@/lib/plans";
import { cleanText } from "@/lib/text";

/** The code behind /20off. */
export const OFFER_CODE = "20OFF";

export type Discount = { id: string; code: string; percentOff: number };
export type DiscountCheck = { ok: true; discount: Discount } | { ok: false; error: string };

export function firstMonthCents(plan: Pick<Plan, "priceCents">, discount: Pick<Discount, "percentOff"> | null): number {
  return discount ? Math.round((plan.priceCents * (100 - discount.percentOff)) / 100) : plan.priceCents;
}

/** Is this code good right now, and unused by this member? Codes are checked here only, never in the browser. */
export async function checkDiscount(input: string, memberId: string | null, reader: DbOrTx = db()): Promise<DiscountCheck> {
  const code = cleanText(input).toUpperCase().slice(0, 40);
  const at = now();
  const [row] = await reader.select().from(discountCodes).where(eq(discountCodes.code, code)).limit(1);
  const open = row?.active && (!row.startsAt || row.startsAt <= at) && (!row.endsAt || row.endsAt > at) && (row.maxUses === null || row.uses < row.maxUses);
  if (!row || !open) return { ok: false, error: "That code isn't valid. Check the spelling, or go on without it." };
  if (memberId) {
    const [used] = await reader
      .select({ at: discountRedemptions.redeemedAt })
      .from(discountRedemptions)
      .where(and(eq(discountRedemptions.codeId, row.id), eq(discountRedemptions.memberId, memberId)))
      .limit(1);
    if (used) return { ok: false, error: "You already used that code. It works once for each member." };
  }
  return { ok: true, discount: { id: row.id, code: row.code, percentOff: row.percentOff } };
}

/** The same for a code somebody typed or put in the address: too many wrong ones, and every code is refused for a while. */
export async function checkTypedCode(input: string, memberId: string | null, headers: Headers): Promise<DiscountCheck> {
  return (await tryCode(memberId, headers, () => checkDiscount(input, memberId))) ?? { ok: false, error: "Too many codes tried. Wait 15 minutes, or go on without a code." };
}

/** Count the use. False when this member had used it, or when the last use went to someone else a moment ago. */
export async function redeemDiscount(tx: Tx, discount: Pick<Discount, "id">, memberId: string): Promise<boolean> {
  const first = await tx.insert(discountRedemptions).values({ codeId: discount.id, memberId, redeemedAt: now() }).onConflictDoNothing().returning({ codeId: discountRedemptions.codeId });
  if (first.length === 0) return false;
  const counted = await tx
    .update(discountCodes)
    .set({ uses: sql`${discountCodes.uses} + 1` })
    .where(and(eq(discountCodes.id, discount.id), sql`(${discountCodes.maxUses} is null or ${discountCodes.uses} < ${discountCodes.maxUses})`))
    .returning({ id: discountCodes.id });
  return counted.length > 0;
}
