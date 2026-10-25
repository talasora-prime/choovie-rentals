import Link from "next/link";
import { HomeFaq } from "@/components/faq/HomeFaq";
import { TitleCard } from "@/components/TitleCard";
import { titles } from "@/lib/catalog";

// Coming soon fixtures live in the shared catalog for search. They are not part of this row.
const featuredTitles = titles.filter((title) => title.kind !== "show" && title.comingSoon !== true);

// Marketing homepage card: the rental offer up top, then featured titles.
export default function Home() {
  return (
    <>
      <section className="shell py-12 sm:py-20">
        <p className="text-sm font-semibold text-gold">Choovie Rentals</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight sm:text-5xl">4K Blu-ray & DVD Rentals by Mail</h1>
        <p className="mt-4 max-w-xl text-muted">
          Pick a monthly plan, build your queue, and we mail the discs to your door. Shipping is included both ways.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#featured" className="btn">
            Explore
          </a>
          <Link href="/subscribe" className="btn-outline">
            See the plans
          </Link>
        </div>
      </section>

      <section id="featured" className="shell">
        <div className="flex items-end justify-between gap-3">
          <h2 className="min-w-0 text-xl font-bold sm:text-2xl">Featured New Release Movies</h2>
          <Link href="/product-type/movies" className="shrink-0 pb-0.5 text-sm font-semibold text-gold">
            See All
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-6">
          {featuredTitles.map((t) => (
            <TitleCard key={t.slug} title={t} />
          ))}
        </div>
      </section>
      <HomeFaq />
    </>
  );
}
