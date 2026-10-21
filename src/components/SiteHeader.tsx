"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Menu, Search, ShoppingCart, UserRound, X } from "lucide-react";
import { nav } from "./nav";

function SearchForm({ className }: { className: string }) {
  return (
    <form action="/product-type/movies" role="search" className={className}>
      <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
      <input
        name="s"
        placeholder="Search titles"
        aria-label="Search titles"
        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
      />
    </form>
  );
}

export function SiteHeader({
  accountLabel = "Login",
  cartCount = 0,
}: {
  accountLabel?: "Login" | "Account";
  cartCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 640px)");
    function closeWhenWide() {
      if (wide.matches) setOpen(false);
    }
    wide.addEventListener("change", closeWhenWide);
    return () => wide.removeEventListener("change", closeWhenWide);
  }, []);

  return (
    <header id="top" className="border-b border-line bg-night/95">
      <div className="shell flex items-center gap-3 py-3">
        <Link href="/" className="inline-flex shrink-0 items-center" onClick={() => setOpen(false)}>
          <img
            src="/choovie-logo.svg"
            alt="Choovie Rentals"
            width={708}
            height={136}
            className="h-6 w-auto max-w-[7.5rem] min-[380px]:h-8 min-[380px]:max-w-none sm:h-9"
          />
        </Link>

        <div className="ml-auto flex items-center gap-1 sm:gap-3">
          {/* Live suggestions as you type come with the Header, search, and footer card. */}
          <SearchForm className="hidden w-40 items-center gap-2 rounded-[var(--radius-btn)] border border-line px-3 py-1.5 sm:flex md:w-52 lg:w-64" />
          <Link href="/my-account" className="grid h-11 w-11 place-items-center hover:text-gold sm:hidden" aria-label={accountLabel}>
            <UserRound size={18} aria-hidden="true" />
          </Link>
          <Link href="/my-account" className="hidden items-center gap-1.5 px-1 text-sm hover:text-gold sm:flex">
            <UserRound size={18} aria-hidden="true" /> {accountLabel}
          </Link>
          <Link href="/cart" className="relative grid h-11 w-11 place-items-center hover:text-gold" aria-label={`Cart, ${cartCount} items`}>
            <ShoppingCart size={20} aria-hidden="true" />
            <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-black">
              {cartCount}
            </span>
          </Link>
          <button
            type="button"
            className="grid h-11 w-11 place-items-center sm:hidden"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </button>
        </div>
      </div>

      <div className="shell pb-3 sm:hidden">
        <SearchForm className="flex items-center gap-2 rounded-[var(--radius-btn)] border border-line px-3 py-2" />
      </div>

      <nav aria-label="Main" className="hidden border-t border-line sm:block">
        <ul className="shell flex items-center justify-center gap-x-4 py-1 text-sm md:gap-x-6 lg:gap-x-8">
          {nav.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="inline-flex whitespace-nowrap py-2 text-muted transition hover:text-gold">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <nav id={menuId} aria-label="Main" hidden={!open} className="border-t border-line sm:hidden">
        <ul className="shell grid py-1 text-sm">
          {nav.map((item) => (
            <li key={item.href} className="border-b border-line last:border-b-0">
              <Link href={item.href} className="block py-3 text-muted hover:text-gold" onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
