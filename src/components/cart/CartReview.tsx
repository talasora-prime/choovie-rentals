"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, CircleCheck, Disc, Lock, Trash2 } from "lucide-react";
import { chosenDiscIds, writeDiscSelection } from "@/lib/cart/browser-selection";
import { findTitle } from "@/lib/catalog";
import type { CartLine } from "@/lib/cart/types";
import { dollars } from "@/lib/plans";

const CHECKED_MARK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2 6.2 4.6 9 10 3' fill='none' stroke='white' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;

function badgeLabel(format: string): string {
  if (format === "4K UHD") return "4K UHD";
  if (format === "Blu-Ray") return "Blu-Ray";
  if (format === "Blu-Ray + Blu-Ray 3D") return "3D";
  return format;
}

function lineSuffix(line: CartLine): string {
  const title = findTitle(line.slug);
  const parts: string[] = [];
  if (title && title.runtime && title.runtime !== "Not in this sample") parts.push(title.runtime);
  if (title?.rating && title.rating !== "Not in this sample") parts.push(title.rating);
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

export function CartReview({ memberId, lines, count }: { memberId: string; lines: CartLine[]; count: number }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(() => lines.map((line) => line.id));
  const lineKey = lines.map((line) => line.id).join("|");

  useEffect(() => {
    const current = lineKey ? lineKey.split("|") : [];
    setSelectedIds(chosenDiscIds(memberId, current));
  }, [memberId, lineKey]);

  async function remove(line: CartLine) {
    if (pendingId) return;
    setPendingId(line.id);
    setError("");
    try {
      const response = await fetch("/api/cart", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lineId: line.id }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "That disc could not be removed. Try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("That disc could not be removed. Try again.");
    } finally {
      setPendingId(null);
    }
  }

  function toggle(lineId: string) {
    setSelectedIds((current) => {
      const next = current.includes(lineId) ? current.filter((id) => id !== lineId) : [...current, lineId];
      writeDiscSelection(memberId, { mode: "explicit", lineIds: next });
      return next;
    });
  }

  const selectedLines = lines.filter((line) => selectedIds.includes(line.id));
  const rentalLabel = selectedLines.length === 0
    ? "No discs selected"
    : `${selectedLines.length}x Included ${selectedLines.length === 1 ? "Rental" : "Rentals"} (${selectedLines.map((line) => line.format).join(", ")})`;
  const checkoutHref = `/checkout?lines=${selectedLines.map((line) => line.id).join(",")}`;

  return (
    <section className="w-full px-6 py-10 sm:py-12 xl:px-[106px]">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/" className="hover:text-gold">
              Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight size={12} />
          </li>
          <li aria-current="page" className="text-white">
            Rental Cart
          </li>
        </ol>
      </nav>
      <h1 className="mt-4 text-3xl font-bold sm:text-4xl">Rental Cart</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Review your selected membership plan and reserved disc shipments before confirming.
      </p>
      <div className="mt-4" role="group" aria-label="All Items">
        <p className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-btn)] bg-gold/10 px-3 text-sm font-medium text-gold">
          <span>All Items</span>
          <span className="text-xs font-normal text-muted">{count}</span>
        </p>
      </div>

      <div className="mt-6 rounded-xl border border-line bg-panel px-4 py-4 text-sm">
        <p>Included disc rentals are $0.00 at checkout.</p>
        <p className="mt-3 rounded-md border border-gold/40 bg-night px-3 py-2 text-gold-soft">
          Disc rentals are $0.00 per line. The old FAQ mentions a $0.01 checkout placeholder that is never charged. Your card will only be charged $0.00 for disc rentals.
        </p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="order-1 min-w-0 rounded-xl border border-line bg-panel p-4 sm:p-5">
          <div className="flex items-center justify-between gap-4 border-b border-line pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <span>Product & rental allocation</span>
            <span className="hidden sm:inline">Subtotal</span>
          </div>
          <ul className="min-w-0">
            {lines.map((line, index) => (
              <li
                key={line.id}
                className="grid grid-cols-[19px_4.5rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-b border-line py-4 sm:grid-cols-[19px_4.5rem_minmax(0,1fr)_5.5rem_auto] sm:items-center"
              >
                <input
                  type="checkbox"
                  className="mt-5 size-[19px] shrink-0 appearance-none rounded-[3px] border-2 border-white/40 bg-transparent checked:border-[#ce9143] checked:bg-[#ce9143] checked:bg-[length:12px_12px] checked:bg-center checked:bg-no-repeat focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143] sm:mt-0"
                  style={selectedIds.includes(line.id) ? { backgroundImage: CHECKED_MARK } : undefined}
                  checked={selectedIds.includes(line.id)}
                  onChange={() => toggle(line.id)}
                  aria-label={`Include ${line.title}, ${line.format} in this order`}
                />
                <span className="flex h-16 w-[4.5rem] flex-col items-center justify-center gap-1 rounded-md border border-line bg-night px-1 text-center text-[10px] font-semibold uppercase leading-tight text-gold-soft">
                  <Disc size={14} aria-hidden="true" />
                  {badgeLabel(line.format)}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/product/${line.slug}`} className="break-words font-semibold hover:text-gold">
                      {line.title}
                    </Link>
                    <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
                      Physical Disc {index + 1}
                    </span>
                    <span className="rounded-full border border-gold/50 px-2 py-0.5 text-[11px] font-semibold text-gold">
                      Included in Plan
                    </span>
                  </div>
                  <p className="mt-1 break-words text-xs text-muted">
                    {badgeLabel(line.format) === line.format ? (
                      `Format: ${line.format}${lineSuffix(line)}`
                    ) : (
                      <>
                        <span>{line.format}</span>
                        {lineSuffix(line)}
                      </>
                    )}
                  </p>
                </div>
                <p className="col-start-3 sm:col-start-auto sm:text-right">
                  <span className="block text-base font-semibold text-[#3DDC97]">{dollars(line.priceCents)}</span>
                  <span className="block text-xs text-muted">Subscription Benefit</span>
                </p>
                <button
                  type="button"
                  className="col-start-4 inline-flex min-h-11 min-w-11 items-center justify-center self-start rounded-[var(--radius-btn)] text-muted hover:text-white disabled:opacity-60 sm:col-start-auto sm:self-center"
                  aria-label={`Remove ${line.title}, ${line.format}`}
                  disabled={pendingId === line.id}
                  onClick={() => remove(line)}
                >
                  {pendingId === line.id ? "Removing…" : <Trash2 size={16} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
          {error ? (
            <p role="alert" tabIndex={-1} className="mt-4 text-sm text-gold-soft">
              {error}
            </p>
          ) : null}
        </div>

        <div className="order-2 flex flex-col gap-2 rounded-lg border border-line bg-panel/60 px-4 py-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between lg:order-3 lg:col-span-2">
          <p className="flex items-start gap-2">
            <CircleCheck size={16} className="mt-0.5 shrink-0 text-[#3DDC97]" aria-hidden="true" />
            Free 2-way prepaid USPS mailer sleeves included with all discs.
          </p>
          <p>No late fees · Keep discs as long as subscribed</p>
        </div>

        <aside className="order-3 h-fit rounded-xl border border-line bg-panel p-5 lg:order-2">
          <h2 className="text-lg font-semibold">Cart totals</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
              <dt className="text-muted">Subtotal</dt>
              <dd>$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">{rentalLabel}</dt>
              <dd className="text-[#3DDC97]">$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">Estimated USPS Ground Shipping</dt>
              <dd className="text-[#3DDC97]">FREE</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
              <dt className="text-muted">Taxes (Calculated at checkout)</dt>
              <dd>$0.00</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-base font-semibold">Total</dt>
              <dd className="text-2xl font-bold text-gold">$0.00</dd>
            </div>
          </dl>
          <p className="mt-1 text-xs text-muted">Ground shipping is free. Disc rentals stay $0.00.</p>
          {selectedLines.length > 0 ? (
            <Link href={checkoutHref} className="btn mt-5 w-full justify-center">
              Proceed to checkout
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : (
            <button type="button" className="btn mt-5 w-full justify-center" disabled aria-describedby="cart-selection-empty">
              Proceed to checkout
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
          <p id="cart-selection-empty" role="status" className="mt-3 text-center text-xs text-muted">
            {selectedLines.length === 0
              ? "Choose at least one disc to check out. Unselected discs stay in your cart."
              : `${selectedLines.length} of ${count} ${count === 1 ? "disc" : "discs"} selected for checkout.`}
          </p>
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted">
            <Lock size={12} aria-hidden="true" className="text-[#3DDC97]" />
            256-bit Encrypted
          </p>
        </aside>
      </div>
    </section>
  );
}
