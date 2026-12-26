// Dates, amounts and addresses the plan pages share. No rule lives here: amounts and dates come from the server's own functions.
import { SHOP_TIME_ZONE } from "@/lib/clock";
import { dollars, type Plan } from "@/lib/plans";
import { boxesPerMonth, ORDERS_PER_BOX } from "@/lib/rentals/rules";

const long = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: SHOP_TIME_ZONE });

/** "January 26, 2027", the day in Milwaukee. */
export const longDate = (moment: Date) => long.format(moment);

export const perMonth = (cents: number) => `${dollars(cents)} a month`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word === "box" ? "es" : "s"}`;

/** "2 orders of 6 discs", "1 box of 12 discs". */
export function planFacts(plan: Plan): { orders: string; boxes: string } {
  return { orders: `${plan.ordersPerMonth} orders of ${plan.atATime} discs`, boxes: `${plural(boxesPerMonth(plan), "box")} of ${plan.atATime * ORDERS_PER_BOX} discs` };
}

function address(path: string, values: Record<string, string | null | undefined>): string {
  const params = new URLSearchParams(Object.entries(values).flatMap(([name, value]) => (value ? [[name, value]] : [])));
  return params.size ? `${path}?${params}` : path;
}

/** The choice lives in the address, so login, reload and the back button keep it. */
export const startHref = (plan: string, code?: string | null, extra: { login?: string } = {}) => address("/subscribe/start", { plan, code, ...extra });
export const changeHref = (plan: string) => address("/subscribe/change", { plan });
