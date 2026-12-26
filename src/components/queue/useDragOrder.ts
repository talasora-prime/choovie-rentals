"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { moveTo } from "@/lib/queue/order";

const EDGE = 90;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Drag a row by its handle, with a mouse, a pen or a finger. While dragging, the page shows the new order with CSS `order`
 * and the elements stay where they are, so the browser never loses the finger. Rows are found by `data-row`.
 */
export function useDragOrder(list: RefObject<HTMLElement | null>, ids: string[], onDrop: (id: string, place: number) => void) {
  const [drag, setDrag] = useState<{ id: string; ids: string[] } | null>(null);
  const live = useRef({ ids, onDrop });
  useLayoutEffect(() => {
    live.current = { ids, onDrop };
  });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    (event: PointerEvent<HTMLElement>, id: string) => {
      if (event.button !== 0 || !event.isPrimary || stop.current) return;
      const from = event.clientY;
      const pointer = event.pointerId;
      let y = from;
      let current: string[] | null = null;
      let frame = 0;

      const follow = () => {
        const box = list.current;
        if (!box || !current) return;
        const speed = y < EDGE ? y - EDGE : y > window.innerHeight - EDGE ? y - window.innerHeight + EDGE : 0;
        if (speed) window.scrollBy(0, speed / 6);
        const inside = y - box.getBoundingClientRect().top;
        const others = [...box.querySelectorAll<HTMLElement>("[data-row]")].filter((row) => row.dataset.row !== id);
        const place = others.filter((row) => row.offsetTop + row.offsetHeight / 2 < inside).length;
        if (current.indexOf(id) !== place) {
          current = moveTo(current, current.indexOf(id), place);
          setDrag({ id, ids: current });
        }
        frame = requestAnimationFrame(follow);
      };
      const move = (next: globalThis.PointerEvent) => {
        if (next.pointerId !== pointer) return;
        y = next.clientY;
        // A tap or a shaky click is not a drag.
        if (current || Math.abs(y - from) < 6) return;
        current = live.current.ids;
        setDrag({ id, ids: current });
        frame = requestAnimationFrame(follow);
      };
      const end = (drop: boolean) => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", escape);
        stop.current = null;
        setDrag(null);
        if (!current) return;
        // The click that follows a drag must not open the move menu.
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
        const place = current.indexOf(id);
        if (drop && place !== live.current.ids.indexOf(id)) live.current.onDrop(id, place);
      };
      const up = (next: globalThis.PointerEvent) => next.pointerId === pointer && end(true);
      const cancel = (next: globalThis.PointerEvent) => next.pointerId === pointer && end(false);
      const escape = (key: KeyboardEvent) => key.key === "Escape" && end(false);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", escape);
      stop.current = () => end(false);
    },
    [list],
  );
  return { start, dragging: drag?.id ?? null, ids: drag?.ids ?? ids };
}

const swallow = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

/** Rows slide to their new place. `order` is any text that changes when the order does. */
export function useSlide(list: RefObject<HTMLElement | null>, order: string) {
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const after = new Map<string, number>();
    const still = calm();
    for (const row of list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []) {
      const id = row.dataset.row!;
      after.set(id, row.offsetTop);
      const old = before.current.get(id);
      if (still || old === undefined || old === row.offsetTop) continue;
      row.animate([{ transform: `translateY(${old - row.offsetTop}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
    before.current = after;
  }, [list, order]);
}
