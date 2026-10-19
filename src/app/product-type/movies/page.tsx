import type { Metadata } from "next";
import Link from "next/link";
import { TitleCard } from "@/components/TitleCard";
import { searchTitles } from "@/lib/catalog";

export const metadata: Metadata = { title: "Movies" };

const formats = ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"];

// Movies catalog and filters card. Reads the sample catalog for now; the card moves search and
// filters to Typesense so the 167-page catalog never loads at once.
export default async function Movies({ searchParams }: { searchParams: Promise<{ s?: string; format?: string }> }) {
  const { s = "", format } = await searchParams;
  const results = searchTitles(s, format);
  return (
    <section className="shell grid gap-10 py-12 lg:grid-cols-[220px_1fr]">
      <aside className="grid content-start gap-3 text-sm">
        <h2 className="font-semibold text-gold">Format</h2>
        <Link href={{ query: s ? { s } : {} }} className={!format ? "text-white" : "text-muted hover:text-white"}>
          All formats
        </Link>
        {formats.map((f) => (
          <Link
            key={f}
            href={{ query: { ...(s ? { s } : {}), format: f } }}
            className={format === f ? "text-white" : "text-muted hover:text-white"}
          >
            {f}
          </Link>
        ))}
      </aside>
      <div>
        <h1 className="text-3xl font-bold">Movies</h1>
        <p className="mt-2 text-sm text-muted">
          {results.length} {results.length === 1 ? "title" : "titles"}
          {s && ` for "${s}"`}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
          {results.map((t) => (
            <TitleCard key={t.slug} title={t} />
          ))}
        </div>
        {results.length === 0 && <p className="mt-6 text-muted">No titles match. Try another search or format.</p>}
      </div>
    </section>
  );
}
