"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingCart, UserRound } from "lucide-react";
import { nav, isActive, type NavItem } from "./nav";
import { SearchBox } from "./search/SearchBox";
import { Logo } from "./Logo";

function NavLink({ item, pathname, className = "", hover = true }: { item: NavItem; pathname: string; className?: string; hover?: boolean }) {
  const active = isActive(pathname, item);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`group relative flex h-11 shrink-0 items-center whitespace-nowrap font-display rounded-[4px] px-3 text-[13px] outline-none! focus-visible:ring-2 focus-visible:ring-gold ${
        active ? "font-semibold text-gold" : hover ? "text-white/80 hover:text-white" : "text-white/80"
      } ${className}`}
    >
      <span className="relative">
        {item.label}
        <span
          aria-hidden="true"
          className={`absolute inset-x-0 -bottom-1.5 h-0.5 bg-gold ${active ? "" : hover ? "opacity-0 group-hover:opacity-100" : "hidden"}`}
        />
      </span>
    </Link>
  );
}

/** Sits beside the logo. Links that do not fit, from the right, move under More. */
function PrimaryNav({ pathname }: { pathname: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLUListElement>(null);
  const moreMeasureRef = useRef<HTMLLIElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const [visibleCount, setVisibleCount] = useState(nav.length);
  const [moreOpen, setMoreOpen] = useState(false);

  useLayoutEffect(() => {
    const measure = () => {
      const box = boxRef.current;
      const list = measureRef.current;
      if (!box || !list || box.clientWidth === 0) return;
      const items = Array.from(list.querySelectorAll<HTMLElement>("[data-nav-item]"));
      const widths = items.map((el) => el.offsetWidth);
      if (widths.length !== nav.length || widths.some((width) => width === 0)) return;
      const gap = Number.parseFloat(getComputedStyle(list).columnGap || "0") || 0;
      const available = box.clientWidth;
      const all = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
      let count = widths.length;
      if (all > available) {
        const moreWidth = moreMeasureRef.current?.offsetWidth ?? 0;
        let used = moreWidth;
        count = 0;
        for (const width of widths) {
          const next = used + gap + width;
          if (next > available) break;
          used = next;
          count += 1;
        }
      }
      setVisibleCount((current) => (current === count ? current : count));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(boxRef.current!);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, []);

  useEffect(() => setMoreOpen(false), [pathname]);

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!moreBtn.current?.parentElement?.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [moreOpen]);

  const shown = nav.slice(0, visibleCount);
  const tail = nav.slice(visibleCount);

  return (
    <nav aria-label="Main" className="relative order-2 hidden min-w-0 md:block md:w-0 md:flex-1">
      <ul ref={measureRef} aria-hidden="true" className="pointer-events-none invisible fixed left-0 top-0 flex w-max gap-2">
        {nav.map((item) => (
          <li key={item.href} data-nav-item className="flex h-11 items-center px-3 font-display text-[13px] font-semibold">
            {item.label}
          </li>
        ))}
        <li ref={moreMeasureRef} className="flex h-11 items-center px-3 font-display text-[13px]">
          More
        </li>
      </ul>
      <div ref={boxRef} className="relative w-full">
        <ul className="flex gap-2">
          {shown.map((item) => (
            <li key={item.href}><NavLink item={item} pathname={pathname} /></li>
          ))}
          {tail.length > 0 && (
            <li className="relative">
              <button
                ref={moreBtn}
                type="button"
                aria-expanded={moreOpen}
                aria-controls="more-nav"
                aria-haspopup="true"
                onClick={() => setMoreOpen((o) => !o)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMoreOpen(false);
                }}
                className={`group flex h-11 items-center rounded-[4px] px-3 font-display text-[13px] outline-none! focus-visible:ring-2 focus-visible:ring-gold ${tail.some((t) => isActive(pathname, t)) ? "font-semibold text-gold" : "text-white/80 hover:text-gold"}`}
              >
                <span className="relative">
                  More
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-1.5 h-0.5 bg-gold ${tail.some((t) => isActive(pathname, t)) ? "" : "opacity-0 group-hover:opacity-100"}`}
                  />
                </span>
              </button>
              {moreOpen && (
                <ul
                  id="more-nav"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setMoreOpen(false);
                      moreBtn.current?.focus();
                    }
                  }}
                  className="absolute left-0 top-full z-30 mt-1 min-w-44 rounded-[4px] border border-white/13 bg-navy p-3 shadow-2xl"
                >
                  {tail.map((item) => (
                    <li key={item.href}><NavLink item={item} pathname={pathname} className="h-10 px-2" /></li>
                  ))}
                </ul>
              )}
            </li>
          )}
        </ul>
      </div>
    </nav>
  );
}

function CartPanel({ count, onClose }: { count: number; onClose: () => void }) {
  return (
    <div
      id="cart-panel"
      role="dialog"
      aria-label="Cart"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="absolute right-6 top-full z-30 mt-1 flex w-[min(342px,calc(100vw-3rem))] flex-col gap-4 rounded-[4px] border border-white/13 bg-navy p-6 shadow-2xl lg:right-12"
    >
      <div className="flex items-start justify-between gap-4">
        <p className="font-display text-base font-semibold">
          {count === 0 ? "Your cart is empty" : `Cart · ${count} ${count === 1 ? "movie" : "movies"}`}
        </p>
        <button type="button" onClick={onClose} className="shrink-0 text-xs text-gold">Close</button>
      </div>
      {count === 0 ? (
        <p className="text-base leading-[26px] text-white/76">Browse movies and shows to find your next rental.</p>
      ) : (
        <p className="text-base leading-[26px] text-white/76">
          {count} {count === 1 ? "movie is" : "movies are"} waiting in your cart.
        </p>
      )}
      <Link href="/product-type/movies" onClick={onClose} className="flex h-11 items-center text-sm font-medium text-gold">
        Browse Movies
      </Link>
      <Link href="/cart" onClick={onClose} className="flex h-11 items-center text-sm font-medium text-white/76 hover:text-white">
        View cart on Choovie
      </Link>
    </div>
  );
}

export function HeaderBar({
  accountLabel,
  cartCount,
}: {
  accountLabel: "Login" | "Account";
  cartCount: number;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  const cartWrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setCartOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (menuOpen) menuClose.current?.focus();
  }, [menuOpen]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!cartWrap.current?.contains(e.target as Node)) setCartOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  // SiteHeader already zeroes this for guests. Clamp here so a bad caller cannot show a negative badge.
  const count = Math.max(0, cartCount);

  return (
    <header id="top" className="relative z-40 border-b border-white/13 bg-navy">
      <div className="relative mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-3 px-6 py-4 lg:gap-x-4 lg:px-12 lg:py-5">
        <Link href="/" aria-label="Choovie Rentals home" className="order-1 flex min-w-20 flex-1 items-center md:w-[150px] md:flex-none md:shrink-0 lg:w-[180px]">
          <Logo className="h-auto w-full max-w-[140px] lg:max-w-[180px]" />
        </Link>

        <PrimaryNav pathname={pathname} />

        <SearchBox className="order-6 w-full md:order-3 md:w-56 md:shrink-0" />

        <Link
          href="/my-account"
          aria-label={accountLabel}
          className="order-3 flex h-11 max-w-44 shrink-0 items-center gap-2 font-display text-[13px] text-white/85 hover:text-gold md:order-4"
        >
          <span className="truncate">{accountLabel}</span>
          <UserRound size={18} aria-hidden="true" className="hidden shrink-0 md:block" />
        </Link>

        {/* contents so the panel anchors to the header bar, not the cart button */}
        <div ref={cartWrap} className="contents">
          <div className="order-4 shrink-0 md:order-5">
            <button
              type="button"
              aria-expanded={cartOpen}
              aria-controls="cart-panel"
              aria-label={`Cart, ${count} ${count === 1 ? "movie" : "movies"}`}
              onClick={() => setCartOpen((o) => !o)}
              className="relative grid h-11 w-11 place-items-center hover:text-gold"
            >
              <ShoppingCart size={20} aria-hidden="true" />
              <span className="absolute right-0.5 top-1 grid size-4 place-items-center rounded-full bg-gold text-[10px] font-semibold text-black">{count}</span>
            </button>
          </div>
          {cartOpen && <CartPanel count={count} onClose={() => setCartOpen(false)} />}
        </div>

        <button
          ref={menuBtn}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen(true)}
          className="order-5 flex h-11 w-[52px] shrink-0 items-center justify-center font-display text-[13px] text-white/76 hover:text-white md:hidden"
        >
          Menu
        </button>

        {menuOpen && (
          <div
            id="mobile-menu"
            role="dialog"
            aria-label="Menu"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setMenuOpen(false);
                menuBtn.current?.focus();
              }
            }}
            className="absolute inset-x-0 top-full z-40 flex flex-col gap-2 border-y border-white/13 bg-navy p-6 shadow-2xl md:hidden"
          >
            <div className="flex h-11 items-start justify-between">
              <p className="font-display text-base font-semibold">Menu</p>
              <button
                ref={menuClose}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  menuBtn.current?.focus();
                }}
                className="flex h-11 w-14 items-center justify-center text-[13px] text-white/76"
              >
                Close
              </button>
            </div>
            {nav.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} hover={false} className="h-11 w-full px-3" />
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
