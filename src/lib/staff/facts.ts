// The small facts on Today, all counted from our own tables.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { now, shopDay, shopDayAfter } from "@/lib/clock";
import { countLow } from "./stock";

export type PlanCount = { slug: string; name: string; members: number };
export type Facts = {
  /** The last 30 days in Milwaukee, today last, also the days without an order. Cancelled orders are left out. */
  orders: { day: string; n: number }[];
  members: { plans: PlanCount[]; total: number; paused: number; ending: number; renewing: number; preview: number };
  discs: { shelf: number; reserved: number; out: number; broken: number; preview: number; low: number };
};

export const ORDER_DAYS = 30;
export const RENEWAL_DAYS = 7;

export async function readFacts(at: Date = now()): Promise<Facts> {
  const first = shopDayAfter(at, 1 - ORDER_DAYS);
  const [orders, plans, [subs], [discs], low] = await Promise.all([
    db().execute<{ day: string; n: number }>(sql`
      select d::date::text as day, count(o.id)::int as n
      from generate_series(${first}::date, ${shopDay(at)}::date, interval '1 day') d
      left join rental_orders o on (o.created_at at time zone 'America/Chicago')::date = d::date and o.status = 'placed'
      group by d order by d`),
    db().execute<PlanCount>(sql`
      select p.slug, p.name, count(s.id)::int as members from plans p left join subscriptions s on s.plan_id = p.id and s.status in ('active', 'paused') group by p.id order by p.price_cents`),
    db().execute<{ total: number; paused: number; ending: number; renewing: number; preview: number }>(sql`
      select count(*)::int as total, count(*) filter (where status = 'paused')::int as paused,
        count(*) filter (where status = 'active' and cancel_at_period_end)::int as ending,
        count(*) filter (where status = 'active' and not cancel_at_period_end and current_period_end between ${at.toISOString()}::timestamp and ${at.toISOString()}::timestamp + make_interval(days => ${RENEWAL_DAYS}))::int as renewing,
        count(*) filter (where gateway = 'preview')::int as preview
      from subscriptions where status in ('active', 'paused')`),
    db().execute<{ shelf: number; reserved: number; out: number; broken: number; preview: number }>(sql`
      select count(*) filter (where status = 'available')::int as shelf, count(*) filter (where status = 'reserved')::int as reserved, count(*) filter (where status = 'out')::int as out,
        count(*) filter (where status in ('damaged', 'lost'))::int as broken, count(*) filter (where preview_data and status not in ('sold', 'retired'))::int as preview
      from disc_copies`),
    countLow(),
  ]);
  return { orders: [...orders], members: { ...subs!, plans: [...plans] }, discs: { ...discs!, low } };
}
