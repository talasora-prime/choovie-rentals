"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronDown, ChevronUp, ChevronsUp, GripVertical, Info, ListPlus, X } from "lucide-react";
import type { Plan } from "@/lib/plans";
import type { QueueLimits } from "@/lib/queue/limits";
import { shipmentGroups } from "@/lib/queue/limits";
import { moveTo, moveToTop, remove } from "@/lib/queue/order";
import { AddTitlesDialog } from "./AddTitlesDialog";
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
  const dragFrom = useRef<number | null>(null);
  const retry = useRef<(() => Promise<void>) | null>(null);

  const atLimit = items.length >= limits.maxTitles;
  const orderCount = items.length === 0 ? 0 : Math.ceil(items.length / limits.discsPerOrder);
  const batchProgress = orderCount === 0 ? 0 : ((orderCount - 1) % limits.ordersPerBatch) + 1;

  async function commit(next: QueueRow[], task: () => Promise<QueuePayload>, message: string) {
    const snapshot = items;
    setItems(next);
    setStatus("Updating your queue…");
    setError("");
    const attempt = async () => {
      setStatus("Updating your queue…");
      setError("");
      try {
        const payload = await task();
        setItems(payload.items.map((item) => present(item, catalog)));
        setLimits(payload.limits);
        setStatus("");
        setAnnouncement(message);
      } catch (cause) {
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
    return commit(next, () => request("PATCH", { action: "order", order: ids }), message);
  }

  async function addTitle(slug: string, format: CatalogChoice["formats"][number]) {
    const title = catalog.find((item) => item.slug === slug);
    setAdding(false);
    await commit(items, () => request("POST", { slug, format }), `${title?.name ?? "Title"} added to your queue.`);
  }

  const groups = shipmentGroups(items, limits);

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1600px] gap-8 px-6 py-8 lg:px-12 lg:py-10">
      <header className="grid gap-3">
        <nav aria-label="Breadcrumb" className="text-sm text-gold">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/" className="hover:text-gold-soft">
                Home
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page">Movie Queue</li>
          </ol>
        </nav>
        <h1 className="text-4xl">Movie Queue</h1>
        <p className="text-muted">Choose what to watch next, then set your priority order.</p>
      </header>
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
          <div className="grid gap-4 border-line lg:border-l lg:pl-6">
            <h2 className="text-lg">How your queue works</h2>
            <ol className="grid gap-3 text-sm">
              <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                <span className="font-semibold text-gold">01</span>
                <div>
                  <p className="font-semibold">Find a title</p>
                  <p className="text-muted">Browse movies and shows you&apos;d like to watch.</p>
                </div>
              </li>
              <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                <span className="font-semibold text-gold">02</span>
                <div>
                  <p className="font-semibold">Choose your order</p>
                  <p className="text-muted">Move favorites to the top of your queue.</p>
                </div>
              </li>
              <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                <span className="font-semibold text-gold">03</span>
                <div>
                  <p className="font-semibold">Keep it yours</p>
                  <p className="text-muted">Add, remove or reorder titles whenever you visit.</p>
                </div>
              </li>
            </ol>
          </div>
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
            <div className="grid gap-4">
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
                              className="flex min-w-0 gap-4 rounded-md border border-line bg-navy p-3"
                              onDragOver={(event) => event.preventDefault()}
                              onDrop={(event) => {
                                event.preventDefault();
                                const from = dragFrom.current;
                                dragFrom.current = null;
                                if (from == null || from === index) return;
                                const next = moveTo(ids, ids[from]!, index);
                                void change(next, `Moved ${items[from]?.name ?? "Title"} to priority ${index + 1}.`);
                              }}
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
                                draggable
                                className="inline-flex h-11 shrink-0 items-center gap-1 self-start px-2 text-sm text-muted"
                                aria-label={`Drag ${item.name}`}
                                onDragStart={(event) => {
                                  dragFrom.current = index;
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", item.discId);
                                }}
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
    </div>
  );
}
