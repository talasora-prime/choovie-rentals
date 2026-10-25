"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ChevronRight, CircleCheck, Lock, Trash2 } from "lucide-react";
import { chosenDiscIds, writeDiscSelection } from "@/lib/cart/browser-selection";
import { findTitle } from "@/lib/catalog";
import type { CartLine } from "@/lib/cart/types";
import { dollars } from "@/lib/plans";

/** Exact fi-rs-checkbox glyph from the selected Cart frame, drawn over the 19px gold fill. */
function CheckedMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 19 19" className="pointer-events-none absolute inset-0 size-[19px]" fill="none">
      <path
        d="M19 19H0V2.375C0 1.74511 0.250222 1.14102 0.695621 0.695621C1.14102 0.250222 1.74511 0 2.375 0L16.625 0C17.2549 0 17.859 0.250222 18.3044 0.695621C18.7498 1.14102 19 1.74511 19 2.375V19ZM1.58333 17.4167H17.4167V2.375C17.4167 2.16504 17.3333 1.96367 17.1848 1.81521C17.0363 1.66674 16.835 1.58333 16.625 1.58333H2.375C2.16504 1.58333 1.96367 1.66674 1.81521 1.81521C1.66674 1.96367 1.58333 2.16504 1.58333 2.375V17.4167Z"
        fill="white"
        fillOpacity="0.76"
      />
      <path
        d="M7.38876 14.186C7.18075 14.1866 6.97469 14.1459 6.78254 14.0663C6.59038 13.9866 6.41594 13.8696 6.26934 13.7221L2.60709 10.0598L3.72651 8.94042L7.38876 12.6027L15.2738 4.71847L16.3932 5.83788L8.50897 13.7221C8.36222 13.8697 8.18764 13.9867 7.99535 14.0663C7.80306 14.1459 7.59688 14.1866 7.38876 14.186V14.186Z"
        fill="white"
        fillOpacity="0.76"
      />
    </svg>
  );
}

/** Exact 24px disc glyph from the selected format badge. */
function FormatDisc() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6" fill="none">
      <path d="M3 12C3 16.9672 7.03276 21 12 21C16.9672 21 21 16.9672 21 12C21 7.03276 16.9672 3 12 3C7.03276 3 3 7.03276 3 12V12" stroke="#94A3B8" strokeWidth="1.8" />
      <path d="M9 12C9 13.6557 10.3443 15 12 15C13.6557 15 15 13.6557 15 12C15 10.3443 13.6557 9 12 9C10.3443 9 9 10.3443 9 12V12" stroke="#94A3B8" strokeWidth="1.8" />
    </svg>
  );
}

function badgeLabel(format: string): string {
  if (format === "4K UHD") return "4K UHD";
  if (format === "Blu-Ray") return "Blu-Ray";
  if (format === "Blu-Ray + Blu-Ray 3D") return "3D";
  return format;
}

function badgeTone(format: string): string {
  if (format === "4K UHD") return "text-[#fbbf24]";
  if (format === "Blu-Ray" || format === "Blu-Ray + Blu-Ray 3D") return "text-[#60a5fa]";
  return "text-[#cbd5e1]";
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
  const [storageNote, setStorageNote] = useState("");
  const [ready, setReady] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => lines.map((line) => line.id));
  const lineKey = lines.map((line) => line.id).join("|");

  useLayoutEffect(() => {
    const current = lineKey ? lineKey.split("|") : [];
    setSelectedIds(chosenDiscIds(memberId, current));
    setReady(true);
  }, [memberId, lineKey]);

  const [updatePending, setUpdatePending] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("");
  const [updateError, setUpdateError] = useState("");
  const updateLock = useRef(false);

  async function updateCart() {
    if (updateLock.current) return;
    updateLock.current = true;
    setUpdatePending(true);
    setUpdateMessage("");
    setUpdateError("");
    try {
      const response = await fetch("/api/cart");
      if (!response.ok) {
        setUpdateError("The cart could not be updated. Try again.");
        return;
      }
      router.refresh();
      setUpdateMessage("Cart updated.");
    } catch {
      setUpdateError("The cart could not be updated. Try again.");
    } finally {
      updateLock.current = false;
      setUpdatePending(false);
    }
  }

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
    const next = selectedIds.includes(lineId)
      ? selectedIds.filter((id) => id !== lineId)
      : [...selectedIds, lineId];
    setSelectedIds(next);
    const saved = writeDiscSelection(memberId, { mode: "explicit", lineIds: next });
    setStorageNote(saved ? "" : "This browser could not save the choice. It still applies to this checkout.");
  }

  const selectedLines = lines.filter((line) => selectedIds.includes(line.id));
  const rentalLabel = selectedLines.length === 0
    ? "No discs selected"
    : `${selectedLines.length} Included ${selectedLines.length === 1 ? "Rental" : "Rentals"} (${selectedLines.map((line) => line.format).join(", ")})`;
  const canCheckout = ready && selectedLines.length > 0;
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
      <h1 className="mt-4 text-[32px] font-semibold leading-[42px] tracking-[-0.9px] sm:text-4xl sm:leading-none">Rental Cart</h1>
      <p className="mt-2 max-w-2xl text-sm font-light text-[#94a3b8]">
        Review your selected membership plan and reserved disc shipments before confirming.
      </p>
      <div className="mt-4 border-b border-[#1f274e] pb-3" role="group" aria-label="All Items">
        <p className="inline-flex h-[34px] items-center gap-2 rounded-lg border border-[rgba(217,154,56,0.4)] bg-[#131738] px-3.5 text-xs font-semibold text-[#d99a38]">
          <span>All Items</span>
          <span className="inline-flex h-5 min-w-[18px] items-center justify-center rounded bg-[#070913] px-1 text-[10px] font-normal text-white">{count}</span>
        </p>
      </div>

      <div className="mt-6 rounded-xl border border-[#1f274e] bg-[#0d0a23] px-4 py-4 text-sm">
        <p className="font-light text-white">Included disc rentals are $0.00 at checkout.</p>
        <p className="mt-3 rounded border border-[#1f274e] bg-[#131738] px-2 py-1 text-xs leading-4 text-[rgba(252,211,77,0.9)]">
          <span className="font-bold text-[#d99a38]">Note: </span>
          Disc rentals are $0.00 per line. (The old FAQ mentions a $0.01 checkout placeholder that is never charged; your card will only be charged $0.00 for disc rentals).
        </p>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <div className="order-1 min-w-0 rounded-2xl border border-[#0d0a23] bg-[#0c1024] p-4 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1)] sm:p-6">
          <div className="flex items-center justify-between gap-4 border-b border-[#1f274e] pb-2 text-xs font-semibold uppercase tracking-[0.6px] text-[#94a3b8]">
            <span>Product & rental allocation</span>
            <span className="hidden sm:inline">Subtotal</span>
          </div>
          <ul className="min-w-0">
            {lines.map((line, index) => (
              <li
                key={line.id}
                className="grid grid-cols-[19px_3rem_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 border-b border-[rgba(31,39,78,0.4)] px-1 py-6 sm:grid-cols-[19px_3rem_minmax(0,1fr)_5.5rem_auto] sm:items-center"
              >
                <span className="relative mt-5 inline-flex size-[19px] shrink-0 sm:mt-0">
                  <input
                    type="checkbox"
                    className="size-[19px] appearance-none rounded-[3px] border-2 border-white/[0.38] bg-transparent checked:border-transparent checked:bg-[#ce9143] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143]"
                    checked={selectedIds.includes(line.id)}
                    onChange={() => toggle(line.id)}
                    aria-label={`Include ${line.title}, ${line.format} in this order`}
                  />
                  {selectedIds.includes(line.id) ? <CheckedMark /> : null}
                </span>
                <span className="flex h-14 w-12 flex-col items-center justify-center gap-0.5 rounded-[6px] border border-[#1f274e] bg-[#131738] px-1 text-center text-[9px] font-bold uppercase leading-[13.5px] tracking-[-0.45px]">
                  <FormatDisc />
                  <span className={badgeTone(line.format)}>{badgeLabel(line.format)}</span>
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/product/${line.slug}`} className="break-words text-sm font-semibold leading-5 hover:text-gold">
                      {line.title}
                    </Link>
                    <span className="rounded border border-[#1f274e] bg-[#131738] px-2.5 py-0.5 text-[10px] leading-[15px] text-[#d99a38]">
                      Physical Disc #{index + 1}
                    </span>
                    <span className="rounded-full border border-[#d99a38] bg-[rgba(245,200,131,0.4)] px-3 py-0.5 text-[10px] leading-4 text-white">
                      Included in Plan
                    </span>
                  </div>
                  <p className="mt-1 break-words text-xs font-light leading-4 text-[#94a3b8]">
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
                  <span className="block text-base font-semibold leading-6 text-[#34d399]">{dollars(line.priceCents)}</span>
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
          <div className="mt-4 flex justify-stretch sm:justify-end">
            <button
              type="button"
              className="btn-outline w-full justify-center sm:w-auto"
              onClick={() => void updateCart()}
              disabled={updatePending}
              aria-busy={updatePending}
            >
              {updatePending ? "Updating cart…" : "Update cart"}
            </button>
          </div>
          {updateMessage ? (
            <p role="status" className="mt-4 text-sm text-gold-soft">
              {updateMessage}
            </p>
          ) : null}
          {updateError ? (
            <p role="alert" className="mt-4 text-sm text-gold-soft">
              {updateError}
            </p>
          ) : null}
          {error ? (
            <p role="alert" tabIndex={-1} className="mt-4 text-sm text-gold-soft">
              {error}
            </p>
          ) : null}
        </div>

        <div className="order-2 flex flex-col gap-2 rounded-xl border border-[#1f274e] bg-[rgba(13,10,35,0.6)] px-4 py-3 text-xs text-[#94a3b8] sm:flex-row sm:items-center sm:justify-between lg:order-3 lg:col-span-2">
          <p className="flex items-start gap-2">
            <CircleCheck size={16} className="mt-0.5 shrink-0 text-[#3DDC97]" aria-hidden="true" />
            Free 2-way prepaid USPS mailer sleeves included with all discs.
          </p>
          <p>No late fees · Keep discs as long as subscribed</p>
        </div>

        <aside className="order-3 h-fit rounded-2xl border border-[#1f274e] bg-[#0d0a23] p-6 shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1)] lg:order-2">
          <h2 className="border-b border-[#1f274e] pb-3 text-xl font-semibold leading-7">Cart totals</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-[#cbd5e1]">Subtotal</dt>
              <dd className="text-base font-semibold">$0.00</dd>
            </div>
            <div className="grid gap-3 border-y border-[rgba(31,39,78,0.8)] py-3 text-xs">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#94a3b8]">{rentalLabel}</dt>
                <dd className="font-semibold text-[#34d399]">$0.00</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#94a3b8]">Estimated USPS Ground Shipping</dt>
                <dd className="text-[#34d399]">FREE</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#94a3b8]">Taxes (Calculated at checkout)</dt>
                <dd className="text-[#cbd5e1]">$0.00</dd>
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-lg font-semibold">Total</dt>
              <dd className="text-2xl font-semibold leading-8 text-[#d99a38]">$0.00</dd>
            </div>
          </dl>
          <p className="text-[11px] font-light leading-5 text-[#94a3b8]">Ground shipping is free. Disc rentals stay $0.00.</p>
          {canCheckout ? (
            <Link href={checkoutHref} className="btn mt-5 h-[52px] w-full justify-center rounded-xl bg-[#d99a38] text-base hover:bg-[#e3b765]">
              Proceed to checkout
              <ArrowRight size={20} aria-hidden="true" />
            </Link>
          ) : (
            <button type="button" className="btn mt-5 h-[52px] w-full justify-center rounded-xl bg-[#d99a38] text-base hover:bg-[#e3b765]" disabled aria-describedby="cart-selection-empty">
              Proceed to checkout
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          )}
          <p id="cart-selection-empty" role="status" className="mt-3 text-center text-xs text-muted">
            {selectedLines.length === 0
              ? "Choose at least one disc to check out. Unselected discs stay in your cart."
              : `${selectedLines.length} of ${count} ${count === 1 ? "disc" : "discs"} selected for checkout.`}
          </p>
          {storageNote ? <p className="mt-2 text-center text-xs text-[#94a3b8]">{storageNote}</p> : null}
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted">
            <Lock size={12} aria-hidden="true" className="text-[#3DDC97]" />
            256-bit Encrypted
          </p>
        </aside>
      </div>
    </section>
  );
}
