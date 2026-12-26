// A small memory for answers many visitors share, such as home page shelves and filter counts. Per process, a few seconds to two minutes.
// Never use it for the stock of a list or a title page, for the queue, the checkout, or anything that belongs to one member.
import { now, shopDay } from "@/lib/clock";

type Entry = { until: number; day: string; value: Promise<unknown> };

const entries = new Map<string, Entry>();
const LIMIT = 500;

/** The saved answer for this key, or a new one. None is kept past midnight in Milwaukee, when coming titles are released. Visitors who ask at the same moment share one query. Errors are not kept. */
export function remember<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
  const day = shopDay(now());
  const found = entries.get(key);
  if (found && found.until > Date.now() && found.day === day) return found.value as Promise<T>;
  const value = load();
  entries.delete(key);
  entries.set(key, { until: Date.now() + seconds * 1000, day, value });
  if (entries.size > LIMIT) entries.delete(entries.keys().next().value!);
  value.catch(() => {
    if (entries.get(key)?.value === value) entries.delete(key);
  });
  return value;
}

/** Call after the commit of a change that visitors should see at once: `change` in lib/staff/box-tx.ts does, and a new order. All of it goes: changes are rare, and reading it again takes a few milliseconds. */
export function clearCatalogCache(): void {
  entries.clear();
}
