import Link from "next/link";
import type { Title } from "@/lib/catalog";
import { formatLine, releaseDateCopy } from "@/lib/coming-soon";

export function Poster({ title, className = "" }: { title: Title; className?: string }) {
  if (title.posterSrc) {
    return <img src={title.posterSrc} alt={title.name} className={`aspect-[2/3] w-full rounded-md object-cover ${className}`} />;
  }
  return (
    <span
      className={`flex aspect-[2/3] items-end break-words rounded-md p-3 text-sm font-semibold shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] ${className}`}
      style={{ background: `linear-gradient(160deg, ${title.poster[0]}, ${title.poster[1]})` }}
    >
      {title.name}
    </span>
  );
}

function MoreInfo({ title, className }: { title: Title; className: string }) {
  return (
    <Link href={`/product/${title.slug}`} className={className}>
      More Info
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
        <path fill="currentColor" d="M4 1.5 8.5 6 4 10.5l-1-1L6.5 6 3 2.5l1-1z" />
      </svg>
    </Link>
  );
}

function ComingSoonCard({ title, layout }: { title: Title; layout: "grid" | "list" }) {
  const date = releaseDateCopy(title.releaseDate, layout);
  const facts = (
    <>
      <h3 className="break-words font-semibold leading-snug">
        {title.name} ({title.year})
      </h3>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[10px] leading-4 text-white">
          <span className="text-gold">{title.genres.join(" / ")}</span>
          {`  ${title.runtime}  |  ${title.rating}`}
        </p>
        {layout === "list" && <p className="shrink-0 text-sm font-medium">$0.00</p>}
      </div>
      {date && <p className="text-[10px] leading-4 text-muted">{date}</p>}
      <p className={layout === "list" ? "text-base text-muted" : "line-clamp-3 text-xs leading-5 text-muted"}>{title.synopsis}</p>
    </>
  );
  const footer = (
    <div className="flex items-center justify-between gap-3 border-t border-white/15 pt-3">
      <p className={layout === "list" ? "text-xs text-muted" : "text-[10px] text-muted"}>{formatLine(title.formats)}</p>
      <MoreInfo title={title} className={`inline-flex items-center gap-1 font-medium text-gold hover:text-gold-soft ${layout === "list" ? "text-sm" : "text-[10px]"}`} />
    </div>
  );
  if (layout === "list") {
    return (
      <article className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-4 rounded-md border-2 border-[#232135] p-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-6 sm:p-4">
        <Link href={`/product/${title.slug}`} className="block">
          <Poster title={title} />
        </Link>
        <div className="grid min-w-0 gap-2">
          {facts}
          {footer}
        </div>
      </article>
    );
  }
  return (
    <article className="grid content-start gap-3">
      <Link href={`/product/${title.slug}`} className="block">
        <Poster title={title} />
      </Link>
      <div className="grid gap-2">
        {facts}
        {footer}
      </div>
    </article>
  );
}

/** The catalog's card: poster, title and year, formats, runtime, rating, More Info. */
export function TitleCard({ title, layout }: { title: Title; layout?: "grid" | "list" }) {
  if (layout) return <ComingSoonCard title={title} layout={layout} />;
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
