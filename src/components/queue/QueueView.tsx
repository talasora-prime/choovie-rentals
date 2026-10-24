"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, ChevronUp, ChevronsUp, GripVertical, Info, ListPlus, X } from "lucide-react";
import type { Plan } from "@/lib/plans";
import type { QueueLimits } from "@/lib/queue/limits";
import { coveredQueueIndex } from "@/lib/queue/drag";
import { shipmentGroups } from "@/lib/queue/limits";
import { moveTo, moveToTop, remove } from "@/lib/queue/order";
import { AddTitlesDialog } from "./AddTitlesDialog";
import { QueueGuide } from "./QueueGuide";
import { QueuePage } from "./QueuePage";
import { QueuePoster } from "./QueuePoster";
import type { CatalogChoice, QueuePayload, QueueRow } from "./types";

function kindLabel(kind: QueueRow["kind"]) {
  return kind === "show" ? "Show" : "Movie";
}

function present(item: QueuePayload["items"][number], catalog: CatalogChoice[]): QueueRow {
  const sample = catalog.find((title) => title.slug === item.slug);
  return {
    discId: item.discId,
    position: item.position,
    slug: item.slug,
    name: sample?.name ?? item.name,
    kind: item.kind,
    year: sample?.year ?? item.year,
    rating: sample?.rating ?? item.rating,
    runtimeLabel: item.runtimeLabel || sample?.runtime || "",
    format: item.format,
    poster: item.poster ?? sample?.poster ?? ["#2a2552", "#0c0828"],
    posterSrc: item.posterSrc ?? sample?.posterSrc,
  };
}

function rowsFromIds(items: QueueRow[], ids: string[]): QueueRow[] {
  const byId = new Map(items.map((item) => [item.discId, item]));
  return ids.map((id, index) => ({ ...byId.get(id)!, position: index + 1 }));
}

async function request(method: string, body?: unknown): Promise<QueuePayload> {
  const response = await fetch("/api/queue", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => null)) as QueuePayload | null;
  if (response.status === 401 || response.status === 403) {
    window.location.assign(payload?.redirectTo || "/my-account?next=/movie-que");
    throw new Error("redirect");
  }
  if (!payload) throw new Error("Your queue wasn't updated");
  if (!response.ok) throw Object.assign(new Error(payload.error || "Your queue wasn't updated"), { payload });
  return payload;
}

export function QueueView({
  plan,
  limits: initialLimits,
  initialItems,
  catalog,
}: {
  plan: Plan;
  limits: QueueLimits;
  initialItems: QueueRow[];
  catalog: CatalogChoice[];
}) {
  const [items, setItems] = useState(initialItems);
  const [limits, setLimits] = useState(initialLimits);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const retry = useRef<(() => Promise<void>) | null>(null);
  const itemsRef = useRef(items);
  const listRef = useRef<HTMLDivElement>(null);
  const dragSession = useRef<{ id: string; order: string[]; grabOffset: number; frame: number } | null>(null);
  itemsRef.current = items;

  const atLimit = items.length >= limits.maxTitles;
  const orderCount = items.length === 0 ? 0 : Math.ceil(items.length / limits.discsPerOrder);
  const batchProgress = orderCount === 0 ? 0 : ((orderCount - 1) % limits.ordersPerBatch) + 1;

  async function commit(next: QueueRow[], task: () => Promise<QueuePayload>, message: string, settle?: Promise<void>) {
    const snapshot = items;
    setItems(next);
    if (!settle) setStatus("Updating your queue…");
    setError("");
    const attempt = async () => {
      if (!settle) setStatus("Updating your queue…");
      setError("");
      try {
        const payload = await task();
        if (settle) await settle;
        setItems(payload.items.map((item) => present(item, catalog)));
        setLimits(payload.limits);
        setStatus("");
        setAnnouncement(message);
      } catch (cause) {
        if (settle) await settle;
        setItems(snapshot);
        setStatus("");
        if (cause instanceof Error && cause.message === "redirect") return;
        const payload = cause instanceof Error && "payload" in cause ? (cause as Error & { payload?: QueuePayload }).payload : undefined;
        if (payload?.code === "limit_reached") {
          if (payload.items) setItems(payload.items.map((item) => present(item, catalog)));
          setError("");
          setAnnouncement("Queue limit reached");
          return;
        }
        setError("Your queue wasn't updated");
        throw cause;
      }
    };
    retry.current = async () => {
      try {
        await attempt();
      } catch {
        // The error panel stays up for Retry.
      }
    };
    try {
      await attempt();
    } catch {
      // Shown in the error panel.
    }
  }

  function change(ids: string[], message: string) {
    const next = rowsFromIds(items, ids);
    const task = () => request("PATCH", { action: "order", order: ids });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof document.startViewTransition !== "function") {
      return commit(next, task, message);
    }
    let release = () => {};
    const settle = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        void commit(next, task, message, settle);
      });
    });
    transition.finished.finally(release);
  }

  function queueRow(id: string) {
    return listRef.current?.querySelector<HTMLElement>(`[data-queue-id="${CSS.escape(id)}"]`) ?? null;
  }

  function layoutBox(node: HTMLElement) {
    const transform = node.style.transform;
    const transition = node.style.transition;
    node.style.transition = "none";
    node.style.transform = "none";
    const box = node.getBoundingClientRect();
    node.style.transform = transform;
    node.style.transition = transition;
    return box;
  }

  function pointerY(clientY: number) {
    const root = listRef.current;
    const session = dragSession.current;
    if (!root || !session) return clientY;
    const row = queueRow(session.id);
    if (!row) return clientY;
    const bounds = root.getBoundingClientRect();
    const style = getComputedStyle(root);
    const insetTop = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.paddingTop);
    const insetBottom = Number.parseFloat(style.borderBottomWidth) + Number.parseFloat(style.paddingBottom);
    const minY = bounds.top + insetTop + session.grabOffset;
    const maxY = bounds.bottom - insetBottom - row.offsetHeight + session.grabOffset;
    if (maxY < minY) return minY;
    return Math.min(Math.max(clientY, minY), maxY);
  }

  function placeDragged(clientY: number) {
    const session = dragSession.current;
    if (!session) return;
    const row = queueRow(session.id);
    if (!row) return;
    const y = pointerY(clientY);
    const top = layoutBox(row).top;
    row.style.transition = "none";
    row.style.transform = `translateY(${y - session.grabOffset - top}px)`;
  }

  function indexCovered(id: string) {
    const nodes = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-queue-id]") ?? [])];
    const from = nodes.findIndex((node) => node.dataset.queueId === id);
    const dragged = from >= 0 ? nodes[from] : null;
    if (!dragged) return from;
    const painted = dragged.getBoundingClientRect();
    const slots = nodes.map((node) => {
      const box = layoutBox(node);
      return { top: box.top, bottom: box.bottom, height: box.height };
    });
    return coveredQueueIndex(slots, from, { top: painted.top, bottom: painted.bottom, height: painted.height });
  }

  function previewOrder(nextIds: string[], clientY: number) {
    const root = listRef.current;
    const session = dragSession.current;
    if (!root || !session) return;
    const before = new Map<string, number>();
    root.querySelectorAll<HTMLElement>("[data-queue-id]").forEach((node) => {
      before.set(node.dataset.queueId!, node.getBoundingClientRect().top);
    });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    flushSync(() => setItems(rowsFromIds(itemsRef.current, nextIds)));
    const others = [...root.querySelectorAll<HTMLElement>("[data-queue-id]")].filter((node) => node.dataset.queueId !== session.id);
    cancelAnimationFrame(session.frame);
    if (!reduced) {
      others.forEach((node) => {
        const delta = (before.get(node.dataset.queueId!) ?? 0) - node.getBoundingClientRect().top;
        node.style.transition = "none";
        node.style.transform = delta ? `translateY(${delta}px)` : "";
      });
    }
    placeDragged(clientY);
    if (reduced) return;
    session.frame = requestAnimationFrame(() => {
      others.forEach((node) => {
        if (!node.style.transform) return;
        node.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
        node.style.transform = "";
      });
    });
  }

  function beginDrag(event: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || dragSession.current) return;
    const row = queueRow(id);
    if (!row) return;
    event.preventDefault();
    const order = itemsRef.current.map((item) => item.discId);
    dragSession.current = { id, order, grabOffset: event.clientY - row.getBoundingClientRect().top, frame: 0 };
    flushSync(() => setDragId(id));
    placeDragged(event.clientY);
    const move = (pointer: PointerEvent) => {
      const session = dragSession.current;
      if (!session) return;
      const y = pointerY(pointer.clientY);
      placeDragged(y);
      const current = itemsRef.current.map((item) => item.discId);
      const from = current.indexOf(session.id);
      const target = indexCovered(session.id);
      if (from >= 0 && target >= 0 && target !== from) previewOrder(moveTo(current, session.id, target), y);
    };
    const end = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const session = dragSession.current;
      dragSession.current = null;
      if (!session) return;
      cancelAnimationFrame(session.frame);
      const nextItems = itemsRef.current;
      const nextIds = nextItems.map((item) => item.discId);
      const changed = pointer.type !== "pointercancel" && nextIds.join("|") !== session.order.join("|");
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const clear = () => {
        const lifted = queueRow(session.id);
        if (lifted) {
          lifted.style.transition = "none";
          lifted.style.transform = "";
        }
        setDragId(null);
        if (!changed && nextIds.join("|") !== session.order.join("|")) setItems(rowsFromIds(itemsRef.current, session.order));
      };
      if (!changed) {
        if (reduced || typeof document.startViewTransition !== "function") clear();
        else document.startViewTransition(() => flushSync(clear));
        return;
      }
      const name = nextItems.find((item) => item.discId === session.id)?.name ?? "Title";
      const task = () => request("PATCH", { action: "order", order: nextIds });
      const message = `Moved ${name} to priority ${nextIds.indexOf(session.id) + 1}.`;
      if (reduced || typeof document.startViewTransition !== "function") {
        clear();
        void commit(nextItems, task, message);
        return;
      }
      let release = () => {};
      const settle = new Promise<void>((resolve) => {
        release = resolve;
      });
      const transition = document.startViewTransition(() => {
        flushSync(() => {
          clear();
          void commit(nextItems, task, message, settle);
        });
      });
      transition.finished.finally(release);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  async function addTitle(slug: string, format: CatalogChoice["formats"][number]) {
    const title = catalog.find((item) => item.slug === slug);
    setAdding(false);
    await commit(items, () => request("POST", { slug, format }), `${title?.name ?? "Title"} added to your queue.`);
  }

  const groups = shipmentGroups(items, limits);

  return (
    <QueuePage>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {status ? (
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="grid gap-3 rounded-md border border-line bg-navy p-4">
          <p>Your queue wasn&apos;t updated</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => void retry.current?.()}>
              Retry
            </button>
            <button type="button" className="btn-outline" onClick={() => setError("")}>
              Back to queue
            </button>
          </div>
        </div>
      ) : null}
      {items.length === 0 ? (
        <section className="grid gap-6 rounded-md border border-line bg-navy p-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="grid content-start gap-4">
            <span className="grid h-12 w-12 place-items-center rounded-md border border-gold/50 text-gold">
              <ListPlus size={22} aria-hidden="true" />
            </span>
            <h2 className="text-2xl">Your queue starts with one title</h2>
            <p className="max-w-xl text-muted">Your Movie Queue is empty. Find something you&apos;d love to watch, then add it to start your list.</p>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className="btn" onClick={() => setAdding(true)}>
                Add your first title
              </button>
              <Link href="/product-type/movies" className="font-semibold text-gold hover:text-gold-soft">
                Browse Movies
              </Link>
            </div>
          </div>
          <QueueGuide />
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_336px]">
          <section className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg">
                  {items.length} {items.length === 1 ? "title" : "titles"} · Priority order
                </h2>
                <p className="text-sm text-muted">Drag to reorder, or use the up and down arrows.</p>
              </div>
              <button type="button" className="btn" onClick={() => setAdding(true)}>
                Add titles
              </button>
            </div>
            {atLimit ? (
              <p role="status" className="rounded-md border border-gold/40 bg-navy px-4 py-3 text-sm text-gold-soft">
                Queue limit reached
              </p>
            ) : null}
            <div ref={listRef} className="queue-list relative grid gap-4 overflow-hidden rounded-md border border-line p-3">
              {groups.map((batch) => (
                <div key={batch.batch} className="grid gap-3">
                  <h3 className="text-sm font-semibold text-muted">Shipping batch {batch.batch}</h3>
                  {batch.orders.map((order) => (
                    <div key={order.order} className="grid gap-3">
                      <p className="text-sm text-gold">{order.order === 1 ? "Order 1 · Next shipment" : `Order ${order.order}`}</p>
                      <ul className="grid gap-3">
                        {order.titles.map((item) => {
                          const index = items.findIndex((row) => row.discId === item.discId);
                          const ids = items.map((row) => row.discId);
                          return (
                            <li
                              key={item.discId}
                              data-queue-id={item.discId}
                              style={{ viewTransitionName: `queue-item-${item.discId}` }}
                              className={`flex min-w-0 gap-4 rounded-md border bg-navy p-3 ${dragId === item.discId ? "queue-row-lift border-gold" : "border-line"}`}
                            >
                              <QueuePoster item={item} className="h-[156px] w-[104px] shrink-0" />
                              <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <p className="text-sm font-semibold text-gold">Priority {item.position}</p>
                                <p className="text-xs text-muted">{kindLabel(item.kind)}</p>
                                <h3 className="text-lg">
                                  {item.name}
                                  {item.year ? ` (${item.year})` : ""}
                                </h3>
                                <p className="text-sm text-muted">
                                  {[item.runtimeLabel, item.rating, item.format].filter(Boolean).join(" · ")}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {index > 0 ? (
                                    <button
                                      type="button"
                                      className="grid h-11 w-11 place-items-center rounded-[4px] border border-line hover:border-gold"
                                      aria-label={`Move ${item.name} up`}
                                      onClick={() => void change(moveTo(ids, item.discId, index - 1), `Moved ${item.name} up.`)}
                                    >
                                      <ChevronUp size={18} aria-hidden="true" />
                                    </button>
                                  ) : null}
                                  {index < items.length - 1 ? (
                                    <button
                                      type="button"
                                      className="grid h-11 w-11 place-items-center rounded-[4px] border border-line hover:border-gold"
                                      aria-label={`Move ${item.name} down`}
                                      onClick={() => void change(moveTo(ids, item.discId, index + 1), `Moved ${item.name} down.`)}
                                    >
                                      <ChevronDown size={18} aria-hidden="true" />
                                    </button>
                                  ) : null}
                                  {index > 0 ? (
                                    <button
                                      type="button"
                                      className="grid h-11 w-11 place-items-center rounded-[4px] border border-line hover:border-gold"
                                      aria-label={`Move ${item.name} to top`}
                                      onClick={() => void change(moveToTop(ids, item.discId), `Moved ${item.name} to the top.`)}
                                    >
                                      <ChevronsUp size={18} aria-hidden="true" />
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="grid h-11 w-11 place-items-center rounded-[4px] border border-line hover:border-gold"
                                    aria-label={`Remove ${item.name}`}
                                    onClick={() =>
                                      void commit(
                                        rowsFromIds(items, remove(ids, item.discId)),
                                        () => request("DELETE", { discId: item.discId }),
                                        `Removed ${item.name}.`,
                                      )
                                    }
                                  >
                                    <X size={18} aria-hidden="true" />
                                  </button>
                                  <Link
                                    href={`/product/${item.slug}`}
                                    className="grid h-11 w-11 place-items-center rounded-[4px] border border-line hover:border-gold"
                                    aria-label={`Details for ${item.name}`}
                                  >
                                    <Info size={18} aria-hidden="true" />
                                  </Link>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="inline-flex h-11 shrink-0 cursor-grab touch-none items-center gap-1 self-start px-2 text-sm text-muted active:cursor-grabbing"
                                aria-label={`Drag ${item.name}`}
                                onPointerDown={(event) => beginDrag(event, item.discId)}
                              >
                                <GripVertical size={16} aria-hidden="true" />
                                Drag
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
          <aside className="grid gap-4">
            <section className="grid gap-4 rounded-md border border-line bg-navy p-5">
              <div>
                <p className="text-sm text-gold">Your subscription</p>
                <h2 className="text-2xl">{plan.name}</h2>
              </div>
              <div>
                <h3 className="text-sm font-semibold">Plan limits</h3>
                <p className="text-sm text-muted">
                  {limits.maxTitles} discs / month · {limits.discsPerOrder} discs per order · {limits.ordersPerMonth} orders / month
                </p>
              </div>
              <p className="text-sm">
                In your queue: {items.length} of {limits.maxTitles} titles
              </p>
              <Link href="/my-account/subscriptions" className="btn-outline w-full justify-center">
                Review plan limits
              </Link>
              <div>
                <h3 className="text-sm font-semibold">Shipping batch</h3>
                <p className="text-sm text-muted">Two orders ship together.</p>
                <p className="text-sm text-muted">
                  Batch progress: {batchProgress} of {limits.ordersPerBatch} orders.
                </p>
              </div>
              <Link href="/subscribe" className="text-center text-sm font-semibold text-gold hover:text-gold-soft">
                View subscription plans
              </Link>
            </section>
            <section className="grid gap-4 rounded-md border border-line bg-navy p-5">
              <h2 className="text-lg">Find your next title</h2>
              <Link href="/product-type/movies" className="btn w-full justify-center">
                Browse movies & shows
              </Link>
            </section>
          </aside>
        </div>
      )}
      <AddTitlesDialog catalog={catalog} queued={items} open={adding} onClose={() => setAdding(false)} onAdd={(slug, format) => void addTitle(slug, format)} />
    </QueuePage>
  );
}
