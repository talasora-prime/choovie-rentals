import type { Metadata } from "next";
import Link from "next/link";
import { TitleCard } from "@/components/TitleCard";
import { findTitles } from "@/lib/search";

export const metadata: Metadata = { title: "Movies" };

const formats = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"];

function chip(active: boolean) {
  return active
    ? "rounded-[var(--radius-btn)] border border-gold px-3 py-1.5 text-white"
    : "rounded-[var(--radius-btn)] border border-line px-3 py-1.5 text-muted hover:text-white";
}

// Movies catalog. Typesense answers `?s=` when it is configured. The sample catalog is the stand-in before that.
export default async function Movies({ searchParams }: { searchParams: Promise<{ s?: string; format?: string }> }) {
  const { s = "", format } = await searchParams;
  // A search covers movies and shows. The unfiltered page stays movies.
  const { items: results, total } = await findTitles(s, format, undefined, undefined, s.trim() ? "catalog" : "movies");
  return (
    <section className="shell grid gap-8 py-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:py-12">
      <aside className="flex flex-wrap items-center gap-2 text-sm lg:grid lg:content-start lg:gap-3">
        <h2 className="w-full font-semibold text-gold">Format</h2>
        <Link href={{ query: s ? { s } : {} }} className={chip(!format)}>
          All formats
        </Link>
        {formats.map((f) => (
          <Link
            key={f}
            href={{ query: { ...(s ? { s } : {}), format: f } }}
            className={chip(format === f)}
          >
            {f}
          </Link>
        ))}
      </aside>
      <div className="min-w-0">
        <h1 className="text-3xl font-bold">Movies</h1>
        <p className="mt-2 text-sm text-muted">
          {total} {total === 1 ? "title" : "titles"}
          {s && ` for "${s}"`}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
          {results.map((t) => (
            <TitleCard key={t.slug} title={t} />
          ))}
        </div>
        {results.length === 0 && <p className="mt-6 text-muted">No titles match. Try another search or format.</p>}
      </div>
    </section>
  );
}
