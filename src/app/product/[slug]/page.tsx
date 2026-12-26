import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TitleActions, TitleFormatProvider } from "@/components/title/TitleActions";
import { findTitle, listedFormats, titles, type Title } from "@/lib/catalog";

export function generateStaticParams() {
  return titles.map((title) => ({ slug: title.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: findTitle(slug)?.name ?? "We don't have that disc" };
}

function catalogDateLabel(value: string) {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${month}/${day}/${year}`;
}

function relatedTitles(title: Title) {
  return (title.related ?? []).map((slug) => findTitle(slug)).filter((item): item is Title => Boolean(item));
}

const hairline = "border-[rgba(255,255,255,0.13)]";
const mutedCopy = "text-[rgba(255,255,255,0.66)]";

function Poster({ title, compact }: { title: Title; compact?: boolean }) {
  const frame = compact
    ? `relative h-[165px] w-[110px] shrink-0 overflow-hidden rounded-[5px] border bg-[#03002b] ${hairline}`
    : `relative h-[555px] w-[370px] max-w-full shrink-0 overflow-hidden rounded-[5px] border bg-[#03002b] ${hairline}`;
  const art = compact
    ? "absolute left-0 top-0 h-[163px] w-[108px] rounded-[4px] object-cover"
    : "absolute left-0 top-0 h-[553px] w-[368px] rounded-[4px] object-cover";
  if (title.posterSrc) {
    return (
      <div className={frame}>
        <img src={title.posterSrc} alt="" className={art} />
      </div>
    );
  }
  return <div className={frame} style={{ background: `linear-gradient(160deg, ${title.poster[0]}, ${title.poster[1]})` }} />;
}

function Genre({ title }: { title: Title }) {
  if (title.genres.length === 0) return null;
  return (
    <p className={`w-fit rounded-full border bg-[#03002b] px-3 py-1 text-[12px] font-normal leading-[18px] text-gold ${hairline}`}>
      {title.genres.join(" / ")}
    </p>
  );
}

function Fact({
  label,
  value,
  tone,
  width = "w-full",
  valueClass = "text-[14px]",
  preserve,
}: {
  label: string;
  value: string;
  tone?: "gold";
  width?: string;
  valueClass?: string;
  preserve?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-1 ${width}`}>
      <dt className={`text-[12px] font-normal leading-[18px] ${mutedCopy}`}>{label}</dt>
      <dd className={`${valueClass} font-medium leading-5 ${preserve ? "whitespace-pre-wrap" : ""} ${tone === "gold" ? "text-gold" : "text-white"}`}>{value}</dd>
    </div>
  );
}

function formatFact(formats: readonly string[]) {
  if (formats.length === 0) return "Not in this sample";
  return formats.map((item) => (item === "4K UHD" ? "4k UHD" : item)).join(", ");
}

function runtimeRatingLabel(runtime: string, rating: string) {
  const left = runtime.trim();
  const right = rating.trim();
  if (left && right) return `${left}  ·  ${right}`;
  return left || right || "Not in this sample";
}

function seasonDiscLabel(name: string) {
  const season = /Season\s+(\d+)/i.exec(name);
  const disc = /Disc\s+(\d+)/i.exec(name);
  const bonus = /bonus/i.test(name);
  return [season ? `Season ${season[1]}` : "", disc ? `Disc ${disc[1]}` : "", bonus ? "Bonus Features" : ""].filter(Boolean).join(" · ");
}

function Credits({ title, layout }: { title: Title; layout: "mobile" | "desktop" }) {
  return (
    <>
      {title.director ? <p className={layout === "mobile" ? "font-semibold text-white" : "font-medium text-white"}>Director: {title.director}</p> : null}
      {title.cast && title.cast.length > 0 ? <p className={`font-medium ${mutedCopy}`}>Cast: {title.cast.join(", ")}</p> : null}
    </>
  );
}

function RelatedPoster({ title }: { title: Title }) {
  const className = `aspect-[184/276] w-full rounded-[4px] border object-cover ${hairline}`;
  if (title.posterSrc) return <img src={title.posterSrc} alt="" className={className} />;
  return <div className={className} style={{ background: `linear-gradient(160deg, ${title.poster[0]}, ${title.poster[1]})` }} />;
}

export default async function TitleDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const title = findTitle(slug);
  if (!title) notFound();
  const related = relatedTitles(title);
  const catalogDate = title.catalogDate ? catalogDateLabel(title.catalogDate) : "Not in this sample";
  const formats = formatFact(listedFormats(title));
  const sound = title.sound ?? "Not in this sample";
  const show = title.kind === "show";
  const runtime = runtimeRatingLabel(title.runtime, title.rating);
  const ratingFact = show ? title.rating.trim() || "Not in this sample" : runtime;
  const seasonDisc = show ? seasonDiscLabel(title.name) : "";
  const catalogHref = show ? "/product-type/tv-shows" : "/product-type/movies";
  const catalogLabel = show ? "← Back to Shows" : "← Back to Movies";

  return (
    <TitleFormatProvider key={title.slug} slug={title.slug} formats={title.formats}>
      <article className="w-full px-6 py-6 sm:py-10 xl:px-12">
        <p className="mb-8 sm:mb-10">
          <Link href={catalogHref} className="btn-outline">
            {catalogLabel}
          </Link>
        </p>

        <div className="grid">
          <div className="flex flex-col gap-4 lg:hidden">
            <div className="flex flex-col gap-2">
              <Genre title={title} />
              <h1 className="break-words text-[22px] font-semibold leading-[30px]">
                {title.name} ({title.year})
              </h1>
            </div>
            <div className="flex items-start gap-4">
              <Poster title={title} compact />
              <dl className="flex min-w-0 flex-1 flex-col gap-3">
                <Fact label="Release date" value={catalogDate} valueClass="text-[13px]" />
                <Fact label={show ? "TV rating" : "Runtime / rating"} value={ratingFact} valueClass="text-[13px]" preserve />
                <Fact label="Formats" value={formats} tone="gold" />
                {seasonDisc ? <Fact label="Season / disc" value={seasonDisc} valueClass="text-[13px]" /> : null}
              </dl>
            </div>
            <div className="flex flex-col gap-6">
              <p className={`text-[16px] font-normal leading-[26px] ${mutedCopy}`}>{title.synopsis}</p>
              <p className={`flex items-center gap-2 whitespace-nowrap text-[12px] font-normal leading-[18px] ${mutedCopy}`}>
                <span>Sound Technology & Dynamic Range:</span>
                <span className="text-gold">{sound}</span>
              </p>
              <TitleActions slug={title.slug} formats={title.formats} trailerUrl={title.trailerUrl} layout="mobile" kind={title.kind} />
              <div className={`flex flex-col gap-2 border-t pt-4 text-[14px] leading-5 ${hairline}`}>
                <Credits title={title} layout="mobile" />
              </div>
            </div>
          </div>

          <div className="hidden lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-12">
            <Poster title={title} />
            <div className="flex min-w-0 flex-col gap-6">
              <div className="flex flex-col gap-4">
                <Genre title={title} />
                <h1 className="break-words text-[42px] font-bold leading-[49px]">
                  {title.name} ({title.year})
                </h1>
              </div>
              <p className={`text-[16px] font-normal leading-[26px] ${mutedCopy}`}>{title.synopsis}</p>
              <dl className="flex w-full flex-wrap gap-x-8 gap-y-4">
                <Fact label="Release date" value={catalogDate} width="w-[120px]" />
                <Fact label={show ? "TV rating" : "Runtime / rating"} value={ratingFact} width="w-[140px]" preserve />
                <Fact label="Available formats" value={formats} tone="gold" width="w-[180px]" />
                <Fact label="Sound Technology & Dynamic Range" value={sound} tone="gold" width="w-[200px] whitespace-nowrap" />
                {seasonDisc ? <Fact label="Season / disc" value={seasonDisc} width="w-[210px]" /> : null}
              </dl>
              <TitleActions slug={title.slug} formats={title.formats} trailerUrl={title.trailerUrl} layout="desktop" kind={title.kind} />
              <div className={`flex flex-col gap-2 border-t pt-4 text-[14px] font-medium leading-5 ${hairline}`}>
                <Credits title={title} layout="desktop" />
              </div>
            </div>
          </div>

          {related.length > 0 ? (
            <section className={`flex flex-col gap-4 border-t pt-6 lg:gap-3 lg:pt-8 ${hairline}`}>
              <div className="flex flex-col gap-4 lg:gap-2">
                <h2 className="text-[22px] font-semibold leading-[30px]">{title.kind === "show" ? "Related TV shows" : "Related Movies"}</h2>
                <p className={`text-[16px] font-normal leading-[26px] lg:text-[12px] lg:leading-[18px] ${mutedCopy}`}>
                  {title.kind === "show" ? "Explore more discs from the catalog." : "Explore more movies from the catalog."}
                </p>
              </div>
              <ul className="grid grid-cols-3 gap-x-3 gap-y-4 lg:grid-cols-6 lg:gap-3">
                {related.map((item) => (
                  <li key={item.slug} className="min-w-0">
                    <Link href={`/product/${item.slug}`} className="flex flex-col gap-2">
                      <RelatedPoster title={item} />
                      <span className="line-clamp-2 min-h-[42px] overflow-hidden text-[14px] font-semibold leading-[21px]">
                        {item.name} ({item.year})
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </article>
    </TitleFormatProvider>
  );
}
