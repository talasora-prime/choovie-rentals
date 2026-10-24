"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu as MenuIcon, ShoppingCart, UserRound } from "lucide-react";
import { nav, isActive, type NavItem } from "./nav";
import { SearchBox } from "./search/SearchBox";
import { Logo } from "./Logo";

function NavLink({
  item,
  pathname,
  className = "",
  hover = true,
  bar = false,
}: {
  item: NavItem;
  pathname: string;
  className?: string;
  hover?: boolean;
  bar?: boolean;
}) {
  const active = isActive(pathname, item);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`choovie-link group relative flex shrink-0 items-center whitespace-nowrap rounded-[4px] px-3 font-display text-[13px] leading-5 outline-none! focus-visible:ring-2 focus-visible:ring-gold ${
        bar ? "h-full" : "h-11"
      } ${
        active ? "font-semibold text-gold" : hover ? "font-normal text-white/76 hover:text-gold" : "font-normal text-white/76"
      } ${className}`}
    >
      {item.label}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bg-gold motion-reduce:transition-none ${
          bar ? "inset-x-0 bottom-0 h-0.5" : "inset-x-3 bottom-0 h-0.5"
        } ${
          active
            ? "opacity-100"
            : hover
              ? "opacity-0 transition-opacity duration-[var(--motion-fast)] ease-[var(--ease-out)] group-hover:opacity-100 group-focus-visible:opacity-100"
              : "hidden"
        }`}
      />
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
      if (!box || !list) return;
      // A collapsed or zero-width slot cannot show links inline. Keep More so the tail stays reachable.
      if (box.clientWidth === 0) {
        setVisibleCount((current) => (current === 0 ? current : 0));
        return;
      }
      const items = Array.from(list.querySelectorAll<HTMLElement>("[data-nav-item]"));
      const widths = items.map((el) => el.offsetWidth);
      if (widths.length !== nav.length || widths.some((width) => width === 0)) return;
      const gap = Number.parseFloat(getComputedStyle(list).columnGap || "0") || 0;
      const available = box.clientWidth;
      const all = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
      let count = widths.length;
      if (all > available) {
        const moreWidth = moreMeasureRef.current?.offsetWidth ?? 0;
        // More must fit before any inline link, or a narrow slot strands the tail.
        if (moreWidth > available) {
          count = 0;
        } else {
          let used = moreWidth;
          count = 0;
          for (const width of widths) {
            const next = used + gap + width;
            if (next > available) break;
            used = next;
            count += 1;
          }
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
  const tailActive = tail.some((item) => isActive(pathname, item));

  return (
    <nav aria-label="Main" className="relative order-2 hidden h-full min-w-0 lg:block lg:w-0 lg:flex-1">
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
      <div ref={boxRef} className="relative h-full w-full">
        <ul className="flex h-full items-stretch gap-2">
          {shown.map((item) => (
            <li key={item.href} className="flex">
              <NavLink item={item} pathname={pathname} bar />
            </li>
          ))}
          {tail.length > 0 && (
            <li className="relative flex">
              <button
                ref={moreBtn}
                type="button"
                aria-expanded={moreOpen}
                aria-controls="more-nav"
                aria-haspopup="true"
                onClick={() => setMoreOpen((open) => !open)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMoreOpen(false);
                }}
                className={`choovie-link group relative flex h-full items-center rounded-[4px] px-3 font-display text-[13px] leading-5 outline-none! focus-visible:ring-2 focus-visible:ring-gold ${
                  tailActive ? "font-semibold text-gold" : "font-normal text-white/76 hover:text-gold"
                }`}
              >
                More
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gold motion-reduce:transition-none ${
                    tailActive
                      ? "opacity-100"
                      : "opacity-0 transition-opacity duration-[var(--motion-fast)] ease-[var(--ease-out)] group-hover:opacity-100 group-focus-visible:opacity-100"
                  }`}
                />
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
                  className="choovie-pop absolute left-0 top-full z-30 mt-1 min-w-44 rounded-[4px] border border-white/13 bg-navy p-3 shadow-2xl"
                >
                  {tail.map((item) => (
                    <li key={item.href}>
                      <NavLink item={item} pathname={pathname} className="w-full px-2" />
                    </li>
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
      className="choovie-pop absolute right-0 top-full z-30 mt-1 flex w-[min(342px,calc(100vw-2.5rem))] flex-col gap-4 rounded-[4px] border border-white/13 bg-navy p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-4">
        <p className="font-display text-base font-semibold">
          {count === 0 ? "Your cart is empty" : `Cart · ${count} ${count === 1 ? "movie" : "movies"}`}
        </p>
        <button type="button" onClick={onClose} className="choovie-link inline-flex h-11 shrink-0 items-center px-2 text-xs text-gold">
          Close
        </button>
      </div>
      {count === 0 ? (
        <p className="text-base leading-[26px] text-white/76">Browse movies and shows to find your next rental.</p>
      ) : (
        <p className="text-base leading-[26px] text-white/76">
          {count} {count === 1 ? "movie is" : "movies are"} waiting in your cart.
        </p>
      )}
      <Link href="/product-type/movies" onClick={onClose} className="choovie-link flex h-11 items-center text-sm font-medium text-gold">
        Browse Movies
      </Link>
      <Link href="/cart" onClick={onClose} className="choovie-link flex h-11 items-center text-sm font-medium text-white/76 hover:text-white">
        View cart on Choovie
      </Link>
    </div>
  );
}

export function HeaderBar({
  accountLabel,
  cartCount,
}: {
  accountLabel: string;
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
    <header id="top" className="site-header relative z-40 border-b border-white/13 bg-navy">
      <div className="relative mx-auto flex w-full max-w-[1440px] flex-col px-5 lg:h-[88px] lg:flex-row lg:items-center lg:gap-4 lg:px-20">
        <div className="flex h-[72px] w-full items-center gap-2 lg:contents">
          <Link
            href="/"
            aria-label="Choovie Rentals home"
            className="order-1 flex h-[72px] min-w-20 flex-1 items-center rounded-[4px] outline-none! focus-visible:ring-2 focus-visible:ring-gold lg:h-auto lg:w-[190px] lg:flex-none lg:shrink-0"
          >
            <Logo className="h-auto w-[140px] max-w-full lg:w-[190px]" />
          </Link>

          <PrimaryNav pathname={pathname} />

          <Link
            href="/my-account"
            aria-label={accountLabel}
            className="choovie-link order-3 flex h-11 max-w-44 shrink-0 items-center gap-2 rounded-[4px] px-1 font-display text-[13px] leading-5 text-white outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold lg:order-4"
          >
            <span className="truncate">{accountLabel}</span>
            <UserRound size={18} aria-hidden="true" className="hidden shrink-0 lg:block" />
          </Link>

          {/* contents so the panel anchors to the header bar, not the cart button */}
          <div ref={cartWrap} className="contents">
            <div className="order-4 shrink-0 lg:order-5">
              <button
                type="button"
                aria-expanded={cartOpen}
                aria-controls="cart-panel"
                aria-label={`Cart, ${count} ${count === 1 ? "movie" : "movies"}`}
                onClick={() => setCartOpen((open) => !open)}
                className="choovie-press relative grid h-11 w-12 place-items-center rounded-[4px] outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold lg:w-14"
              >
                <ShoppingCart size={20} aria-hidden="true" />
                <span className="absolute right-0 top-1 grid size-5 place-items-center rounded-[10px] bg-gold font-sans text-xs font-normal leading-none text-[#020017]">
                  {count}
                </span>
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
            className="choovie-press order-5 flex h-11 w-[52px] shrink-0 items-center justify-center rounded-[4px] font-display text-[13px] leading-5 text-white/76 outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold lg:hidden"
          >
            <MenuIcon size={22} aria-hidden="true" />
            <span className="sr-only">Menu</span>
          </button>
        </div>

        <SearchBox className="order-6 w-full pb-4 lg:order-3 lg:w-60 lg:shrink-0 lg:self-center lg:pb-0" />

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
            className="choovie-pop absolute inset-x-0 top-full z-40 flex flex-col gap-2 border-y border-white/13 bg-navy px-5 py-4 shadow-2xl lg:hidden"
          >
            <div className="flex h-11 items-center justify-between">
              <p className="font-display text-base font-semibold">Menu</p>
              <button
                ref={menuClose}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  menuBtn.current?.focus();
                }}
                className="flex h-11 w-14 items-center justify-center rounded-[4px] text-[13px] text-white/76 outline-none! focus-visible:ring-2 focus-visible:ring-gold"
              >
                Close
              </button>
            </div>
            {nav.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} hover={false} className="w-full px-3" />
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
