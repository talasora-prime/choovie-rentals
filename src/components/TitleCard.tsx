import Link from "next/link";
import type { Title } from "@/lib/catalog";

export function Poster({ title, className = "" }: { title: Title; className?: string }) {
  return (
    <span
      className={`flex aspect-[2/3] items-end break-words rounded-md p-3 text-sm font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] ${className}`}
      style={{ background: `linear-gradient(160deg, ${title.poster[0]}, ${title.poster[1]})` }}
    >
      {title.name}
    </span>
  );
}

/** The catalog's card: poster, title and year, formats, runtime, rating, More Info. */
export function TitleCard({ title }: { title: Title }) {
  return (
    <article className="grid gap-3">
      <Link href={`/product/${title.slug}`}>
        <Poster title={title} />
      </Link>
      <div className="grid gap-1">
        <h3 className="break-words font-semibold">
          {title.name} <span className="font-normal text-muted">({title.year})</span>
        </h3>
        <p className="break-words text-xs text-muted">
          {title.formats.join(", ")} · {title.runtime} · {title.rating}
        </p>
        <Link href={`/product/${title.slug}`} className="text-sm font-semibold text-gold hover:text-gold-soft">
          More Info
        </Link>
      </div>
    </article>
  );
}
