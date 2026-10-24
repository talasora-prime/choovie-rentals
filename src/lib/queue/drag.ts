/** A row trades places once the dragged title covers this much of it. */
export const SWAP_COVERAGE = 0.75;

export type DragBox = { top: number; bottom: number; height: number };

/**
 * Slot the dragged row should occupy.
 * `slots` are layout boxes in queue order. `drag` is where the row is painted.
 * It stays put until that painted box covers at least three quarters of another row,
 * so the last title can still be reached while the card is kept inside the queue.
 */
export function coveredQueueIndex(slots: readonly DragBox[], from: number, drag: DragBox): number {
  if (from < 0 || from >= slots.length) return from;
  const home = slots[from]!;
  const movingDown = drag.top + drag.height / 2 >= home.top + home.height / 2;
  let bestIndex = from;
  let bestCoverage = SWAP_COVERAGE;
  slots.forEach((slot, index) => {
    if (index === from || slot.height <= 0) return;
    const overlap = Math.min(drag.bottom, slot.bottom) - Math.max(drag.top, slot.top);
    if (overlap <= 0) return;
    const coverage = overlap / slot.height;
    if (coverage < SWAP_COVERAGE) return;
    const first = bestIndex === from;
    const greater = coverage > bestCoverage;
    const sameButFurther = coverage === bestCoverage && (movingDown ? index > bestIndex : index < bestIndex);
    if (first || greater || sameButFurther) {
      bestCoverage = coverage;
      bestIndex = index;
    }
  });
  return bestIndex;
}
