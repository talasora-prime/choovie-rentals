import Link from "next/link";

const filters = [
  { label: "All", selected: true },
  { label: "Movies", selected: false },
  { label: "Shows", selected: false },
] as const;

export function EmptyCart() {
  return (
    <section className="w-full px-6 py-8 sm:py-12 xl:px-14">
      <h1 className="sr-only">Rental Cart</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Cart filters">
        {filters.map((filter) => (
          <p
            key={filter.label}
            className={`inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-btn)] px-3 text-sm font-medium ${filter.selected ? "bg-gold/10 text-gold" : "text-muted"}`}
          >
            <span>{filter.label}</span>
            <span className="text-xs font-normal">0</span>
          </p>
        ))}
      </div>
      <div className="mt-6 flex min-h-[16rem] flex-col justify-center gap-4 rounded-lg border border-line bg-panel p-6 sm:p-8">
        <h2 className="text-[22px] font-semibold leading-8">Your Rental Cart is Empty</h2>
        <p className="text-sm font-light text-muted">Explore Movies and Shows to find your next watch.</p>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Link href="/product-type/movies" className="btn min-h-11 justify-center">
            Explore Movies
          </Link>
          <Link href="/product-type/tv-shows" className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-gold hover:text-gold-soft">
            Explore Shows
          </Link>
        </div>
      </div>
      <aside className="sr-only" aria-label="Cart totals">$0.00</aside>
    </section>
  );
}
