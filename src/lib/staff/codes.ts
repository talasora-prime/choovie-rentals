// One discount code: who used it, and its limit and last day after it was made. listCodes, createCode and switchCode are in people.ts.
import { count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { discountCodes, discountRedemptions, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { change, isId, Refused, type Actor, type Database, type Done, type No } from "./box-tx";
import { PAGE_SIZE, toPage, type Page } from "./paging";
import type { CodeRow } from "./people";

export type CodeUse = { memberId: string; name: string; email: string; at: Date };

export async function readCode(code: string, page: number): Promise<{ code: CodeRow; uses: Page<CodeUse> } | null> {
  const [row] = await db().select().from(discountCodes).where(eq(discountCodes.code, code.toUpperCase()));
  if (!row) return null;
  const mine = eq(discountRedemptions.codeId, row.id);
  const [uses, [total]] = await Promise.all([
    db()
      .select({ memberId: users.id, name: sql<string>`coalesce(nullif(trim(${users.name}), ''), ${users.username})`, email: users.email, at: discountRedemptions.redeemedAt })
      .from(discountRedemptions)
      .innerJoin(users, eq(users.id, discountRedemptions.memberId))
      .where(mine)
      .orderBy(desc(discountRedemptions.redeemedAt), desc(users.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db().select({ n: count() }).from(discountRedemptions).where(mine),
  ]);
  return { code: row, uses: toPage(uses, total?.n ?? 0, page) };
}

/** What the edit form was made from, so two people cannot undo each other without noticing. Uses are left out: they change on their own. */
export const codeStamp = (code: Pick<CodeRow, "description" | "maxUses" | "startsAt" | "endsAt">) => JSON.stringify([code.description, code.maxUses, code.startsAt, code.endsAt]);

/** The percentage and the name stay: members were promised those. A new percentage is a new code. */
export function updateCode(actor: Actor, input: { codeId: string; description: string; maxUses: number | null; startsAt: Date | null; endsAt: Date | null; seen: string }, database: Database = db()): Promise<Done | No> {
  return change(database, async (tx) => {
    const [code] = isId(input.codeId) ? await tx.select().from(discountCodes).where(eq(discountCodes.id, input.codeId)).for("update") : [];
    if (!code) throw new Refused("This code does not exist.");
    if (input.seen !== codeStamp(code)) throw new Refused("Someone else changed this code while you were typing. Load the page again and save then.");
    const { maxUses, startsAt, endsAt } = input;
    if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000)) throw new Refused("The limit must be 1 or more, or empty for no limit.");
    if (maxUses !== null && maxUses < code.uses) throw new Refused(`${code.code} was used ${code.uses} times already, so the limit cannot be lower. Switch the code off to stop it.`);
    if (startsAt && endsAt && endsAt <= startsAt) throw new Refused("The last day cannot be before the first day.");
    await tx.update(discountCodes).set({ description: input.description.trim().slice(0, 200), maxUses, startsAt, endsAt }).where(eq(discountCodes.id, code.id));
    await audit(tx, { actorId: actor.id, action: "code.edited", entity: "discount", entityId: code.id, data: { code: code.code, limitFrom: code.maxUses, limitTo: maxUses, endsAt: endsAt?.toISOString() ?? null } });
    return { ok: true, message: `${code.code} saved.` };
  });
}
