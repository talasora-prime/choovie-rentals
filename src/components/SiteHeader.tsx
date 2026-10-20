import Link from "next/link";
import { Search, ShoppingCart, UserRound } from "lucide-react";
import { nav } from "./nav";

export function SiteHeader() {
  return (
    <header id="top" className="border-b border-line bg-night/95">
      <div className="shell flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
        <Link href="/" className="inline-flex shrink-0 items-center">
          <img src="/choovie-logo.svg" alt="Choovie Rentals" width={708} height={136} className="h-9 w-auto" />
        </Link>

        <nav aria-label="Main" className="order-3 w-full overflow-x-auto lg:order-none lg:w-auto">
          <ul className="flex gap-5 whitespace-nowrap text-sm">
            {nav.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-muted transition hover:text-gold">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          {/* Live suggestions as you type come with the Header, search, and footer card. */}
          <form action="/product-type/movies" role="search" className="hidden items-center gap-2 rounded-[var(--radius-btn)] border border-line px-3 py-1.5 sm:flex">
            <Search size={16} className="text-muted" aria-hidden="true" />
            <input name="s" placeholder="Search titles" aria-label="Search titles" className="w-36 bg-transparent text-sm outline-none placeholder:text-muted" />
          </form>
          <Link href="/my-account" className="flex items-center gap-1.5 text-sm hover:text-gold">
            <UserRound size={18} aria-hidden="true" /> Login
          </Link>
          <Link href="/cart" className="relative flex items-center hover:text-gold" aria-label="Cart, 0 items">
            <ShoppingCart size={20} aria-hidden="true" />
            <span className="absolute -right-2 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-black">0</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
