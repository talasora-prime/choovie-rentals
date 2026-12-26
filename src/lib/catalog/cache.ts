// A small memory for answers many visitors share, such as home page shelves and filter counts. Per process, a few seconds to a minute.
// Never use it for the stock of a title page, the queue or the checkout.
type Entry = { until: number; value: Promise<unknown> };

const entries = new Map<string, Entry>();
const LIMIT = 500;

/** The saved answer for this key, or a new one. Visitors who ask at the same moment share one query. Errors are not kept. */
export function remember<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
  const found = entries.get(key);
  if (found && found.until > Date.now()) return found.value as Promise<T>;
  const value = load();
  entries.delete(key);
  entries.set(key, { until: Date.now() + seconds * 1000, value });
  if (entries.size > LIMIT) entries.delete(entries.keys().next().value!);
  value.catch(() => {
    if (entries.get(key)?.value === value) entries.delete(key);
  });
  return value;
}

/** Call after a change that visitors should see at once. */
export function clearCatalogCache(): void {
  entries.clear();
}
