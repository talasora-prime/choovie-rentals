import Link from "next/link";
import { TitleCard } from "@/components/TitleCard";
import { titles } from "@/lib/catalog";

// Marketing homepage card: the rental offer up top, then featured titles.
export default function Home() {
  return (
    <>
      <section className="shell py-20">
        <p className="text-sm font-semibold text-gold">Choovie Rentals</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight sm:text-5xl">4K Blu-ray & DVD Rentals by Mail</h1>
        <p className="mt-4 max-w-xl text-muted">
          Pick a monthly plan, build your queue, and we mail the discs to your door. Shipping is included both ways.
        </p>
        <div className="mt-8 flex gap-3">
          <a href="#featured" className="btn">
            Explore
          </a>
          <Link href="/subscribe" className="btn-outline">
            See the plans
          </Link>
        </div>
      </section>

      <section id="featured" className="shell">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-bold">Featured New Release Movies</h2>
          <Link href="/product-type/movies" className="text-sm font-semibold text-gold">
            See All
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-6">
          {titles.map((t) => (
            <TitleCard key={t.slug} title={t} />
          ))}
        </div>
      </section>
    </>
  );
}
