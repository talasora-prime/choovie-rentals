import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Poster } from "@/components/TitleCard";
import { findTitle, titles } from "@/lib/catalog";

export function generateStaticParams() {
  return titles.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: findTitle(slug)?.name ?? "Title" };
}

// Title detail card: the title's facts, a format choice, and Add to cart.
// Adding to the cart is still to build: it must keep the chosen format.
export default async function TitleDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = findTitle(slug);
  if (!title) notFound();
  return (
    <section className="shell grid gap-8 py-10 md:grid-cols-[240px_minmax(0,1fr)] md:gap-10 md:py-12">
      <Poster title={title} className="mx-auto w-full max-w-xs text-lg md:max-w-none" />
      <div className="grid min-w-0 content-start gap-4">
        <h1 className="break-words text-3xl font-bold sm:text-4xl">{title.name}</h1>
        <p className="text-sm text-muted">
          {title.genres.join(", ")} · {title.year} · {title.runtime} · {title.rating}
        </p>
        <p className="max-w-xl text-muted">{title.synopsis}</p>
        <fieldset className="mt-2">
          <legend className="text-sm font-semibold">Format</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {title.formats.map((f, i) => (
              <label key={f} className="cursor-pointer rounded-[var(--radius-btn)] border border-line px-3 py-1.5 text-sm has-[:checked]:border-gold has-[:checked]:text-gold">
                <input type="radio" name="format" value={f} defaultChecked={i === 0} className="sr-only" />
                {f}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className="btn" disabled>
            Add to cart
          </button>
          <span className="text-sm text-muted">Rental: $0.00 with your plan</span>
        </div>
      </div>
    </section>
  );
}
