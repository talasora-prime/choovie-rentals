// The order of a queue as plain functions. The server saves with them and the page shows the result before the answer is back.

/** A copy of the list with `item` at a zero-based place. A place past the end means the end. */
export function insertAt<T>(list: readonly T[], item: T, place: number): T[] {
  const at = Math.min(Math.max(0, place), list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
}

/** Move one entry to a zero-based place. The others keep their order. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list];
  return insertAt([...list.slice(0, from), ...list.slice(from + 1)], list[from]!, to);
}
