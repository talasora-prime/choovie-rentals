import Link from "next/link";
import { listedFormats, type Title } from "@/lib/catalog";
import { formatLine, releaseDateCopy } from "@/lib/coming-soon";

function titleMeta(title: Title) {
  return [listedFormats(title).join(", "), title.runtime.trim(), title.rating.trim()].filter(Boolean).join(" · ");
}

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
  const grid = layout === "grid";
  const poster = <Poster title={title} className="rounded-[5px]! border border-white/[0.13]" />;
  const body = (
    <div className={grid ? "grid pt-[15px]" : "grid min-w-0 gap-0 pl-2.5"}>
      <h3
        className={
          grid
            ? "min-h-11 break-words pb-1.5 font-heading text-[15px] font-medium leading-[23.25px]"
            : "min-h-11 break-words pb-1.5 pt-3 font-heading text-[22px] font-semibold leading-[30px]"
        }
      >
        {title.name} ({title.year})
      </h3>
      <p className={grid ? "min-h-8 pb-[13px] text-[10px] leading-4 text-gold" : "min-h-8 pb-2 text-xs leading-[18px] text-gold"}>
        {title.genres.join(" / ")}
      </p>
      <div className={grid ? "flex items-center justify-between gap-3 pb-3 text-[11px] leading-normal" : "flex items-center justify-between gap-3 pb-1 pr-6 text-xs leading-[18px]"}>
        <p className="text-white/[0.76]">
          {title.runtime.trim() ? title.runtime.trim() : null}
          {title.runtime.trim() && title.rating.trim() ? (
            <>
              {" "}
              <span className="text-white">|</span>{" "}
            </>
          ) : null}
          {title.rating.trim() ? <span className={grid ? "text-[10px]" : undefined}>{title.rating.trim()}</span> : null}
        </p>
        <p className={grid ? "shrink-0 text-[11px] font-medium text-white" : "shrink-0 text-sm font-medium leading-5 text-white"}>$0.00</p>
      </div>
      {date ? <p className={grid ? "text-[10px] leading-[17px] text-white/[0.66]" : "text-xs leading-[18px] text-white/[0.66]"}>{date}</p> : null}
      <p className={grid ? "line-clamp-3 pb-4 text-[12px] leading-[21.6px] text-white/[0.66]" : "pb-3 text-base leading-[26px] text-white/[0.66]"}>{title.synopsis}</p>
      <div className={grid ? "flex h-11 items-center justify-between gap-3 border-t border-white/[0.13]" : "flex h-11 items-center justify-between gap-3 border-t border-white/[0.13] pr-6"}>
        <p className={grid ? "text-[10px] leading-[17px] text-white/[0.66]" : "text-xs leading-[18px] text-white/[0.66]"}>{formatLine(title.formats)}</p>
        <MoreInfo
          title={title}
          className={
            grid
              ? "inline-flex items-center gap-[5px] text-[10px] font-medium text-gold hover:text-gold-soft"
              : "inline-flex items-center gap-[5px] text-sm font-medium leading-5 text-gold hover:text-gold-soft"
          }
        />
      </div>
    </div>
  );
  if (layout === "list") {
    return (
      <article className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-4 rounded-md border-2 border-[#232135] p-3 sm:max-[1355px]:grid-cols-[200px_minmax(0,1fr)] sm:max-[1355px]:gap-6 sm:max-[1355px]:p-4 min-[1356px]:grid-cols-[246.5px_minmax(0,1fr)] min-[1356px]:gap-6 min-[1356px]:p-0">
        <Link href={`/product/${title.slug}`} className="block">
          {poster}
        </Link>
        {body}
      </article>
    );
  }
  return (
    <article className="grid min-w-0 content-start">
      <Link href={`/product/${title.slug}`} className="block">
        {poster}
      </Link>
      {body}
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
        {titleMeta(title) ? <p className="break-words text-xs text-muted">{titleMeta(title)}</p> : null}
        <Link href={`/product/${title.slug}`} className="text-sm font-semibold text-gold hover:text-gold-soft">
          More Info
        </Link>
      </div>
    </article>
  );
}
