import Link from "next/link";
import type { Title } from "@/lib/catalog";
import { Artwork } from "@/components/marketing/Artwork";
import { posterForTitle } from "@/components/marketing/figma-assets";

export function Poster({ title, className = "" }: { title: Title; className?: string }) {
  const src = posterForTitle(title.name, title.year);
  return (
    <span className={["title-poster", className].filter(Boolean).join(" ")}>
      <Artwork
        src={src}
        alt={src ? `${title.name} poster` : ""}
        title={title.name}
      />
    </span>
  );
}

/** The catalog's card: poster, title and year, synopsis, rental price, formats, runtime, rating, genres, and More Info. */
export function TitleCard({ title }: { title: Title }) {
  return (
    <article className="grid min-w-0 gap-3">
      <Link href={`/product/${title.slug}`} aria-label={`${title.name} poster`}>
        <Poster title={title} />
      </Link>
      <div className="grid min-w-0 gap-2">
        <h3 className="break-words font-semibold">
          {title.name}
          {title.year > 0 ? <span className="font-normal text-muted"> ({title.year})</span> : null}
        </h3>
        {title.synopsis ? <p className="line-clamp-3 break-words text-sm leading-6 text-white/80">{title.synopsis}</p> : null}
        <p className="text-sm font-semibold text-gold">$0.00</p>
        <p className="break-words text-xs leading-5 text-muted">
          {[title.formats.join(", "), title.runtime, title.rating, title.genres.join(", ")].filter(Boolean).join(" · ")}
        </p>
        <Link href={`/product/${title.slug}`} className="w-fit text-sm font-semibold text-gold hover:text-gold-soft">
          More Info
        </Link>
      </div>
    </article>
  );
}
