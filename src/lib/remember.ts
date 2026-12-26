type Entry = { until: number; value: Promise<unknown> };
const kept = new Map<string, Entry>();

/** Keeps an answer that is the same for every visitor in this server's memory for a short time. Never use it for member data. */
export function remember<T>(key: string, seconds: number, read: () => Promise<T>): Promise<T> {
  const found = kept.get(key);
  if (found && found.until > Date.now()) return found.value as Promise<T>;
  const value = read();
  kept.set(key, { until: Date.now() + seconds * 1000, value });
  value.catch(() => kept.delete(key));
  return value;
}
