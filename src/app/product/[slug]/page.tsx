import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/JsonLd";
import { dayText, discDate, fullName, runtimeText, splitDiscLabel } from "@/components/site/format";
import { groupSeasons } from "@/components/catalog/group-seasons";
import { COMING_SOON, MOVIES, SHOWS } from "@/components/site/nav";
import { ChosenAdd, ChosenBar, ChosenSeason, ChosenSpine, FormatChoice, FormatPicker } from "@/components/title/FormatChoice";
import { AllDiscs, TitleFacts } from "@/components/title/TitleFacts";
import { PosterLarge } from "@/components/title/PosterLarge";
import { TrailerButton } from "@/components/title/TrailerButton";
import { youtubeId } from "@/components/title/trailer";
import { Poster } from "@/components/ui/Poster";
import { Shelf } from "@/components/ui/Shelf";
import { Spine } from "@/components/ui/Spine";
import { getTitle, relatedTitles } from "@/lib/catalog/queries";
import type { TitleCard, TitleDetail } from "@/lib/catalog/types";
import { now, shopDay } from "@/lib/clock";
import { backdropSrcSet, backdropUrl } from "@/lib/media";
import { titleJsonLd, titleMeta } from "@/lib/seo";
import "@/components/title/title.css";

type Props = { params: Promise<{ slug: string }> };
const readTitle = cache(getTitle);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const title = await readTitle((await params).slug);
  return title ? titleMeta(title) : { title: "We don't have that disc" };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const [title, related] = await Promise.all([readTitle(slug), relatedTitles(slug, 18)]);
  if (!title) notFound();
  const trailer = youtubeId(title.trailerUrl);
  const { season } = splitDiscLabel(title.discLabel);
  // Next to the case: the other discs of the season, or for a film the two titles most like it.
  const sameSeason = title.siblings.filter((disc) => splitDiscLabel(disc.discLabel).season === season);
  const beside = sameSeason.length ? sameSeason : related.slice(0, 2);
  const shelf = related.filter((item) => !beside.includes(item));
  const card = toCard(title);
  const [set] = groupSeasons([card, ...sameSeason.map(toCard)]);
  return (
    <FormatChoice key={title.slug} title={card}>
      <JsonLd data={titleJsonLd(title)} />
      <article className="title">
        {title.backdropKey ? <Backdrop id={title.backdropKey} /> : null}
        <div className="ui-wrap">
          <BackLink title={title} />
          <div className="title-stand">
            <div className="title-discs">
              <span className="ui-case title-case">
                <span aria-hidden="true" className="contents"><ChosenSpine /></span>
                <PosterLarge posterKey={title.posterKey} name={fullName(title)}><Poster posterKey={title.posterKey} color={title.posterColor} alt={`Poster of ${title.name}`} sizes="(max-width: 899px) 250px, (max-width: 1500px) 30vw, 440px" priority /></PosterLarge>
              </span>
              {beside.length ? <Beside label={sameSeason.length ? `The other discs of ${season.toLowerCase()}` : `Next to ${title.name} on the shelf`} discs={beside} /> : null}
            </div>
            <div className="title-text">
              <h1 data-long={title.name.length > 28 || undefined}>{title.name}</h1>
              {title.discLabel ? <p className="title-disc">{title.discLabel}{title.episodes ? <small>{title.episodes}</small> : null}</p> : null}
              <p className="title-facts">{[title.year, title.rating, runtimeText(title.runtimeMinutes), title.comingSoon ? "" : discDate(title.releaseDate, shopDay(now()))].filter(Boolean).map((fact) => <span key={fact}>{fact}</span>)}</p>
              {title.comingSoon ? <ComingSoon day={title.releaseDate} /> : null}
              {title.synopsis ? <p className="title-synopsis">{title.synopsis}</p> : null}
              <FormatPicker />
              <div className="title-actions"><ChosenAdd />{sameSeason.length ? <ChosenSeason name={`${title.name}, ${season}`} discs={set!.discs} /> : null}{trailer ? <TrailerButton id={trailer} name={fullName(title)} /> : null}</div>
            </div>
          </div>
        </div>
        <div className="ui-ledge" aria-hidden="true" />
        <TitleFacts title={title} />
      </article>
      {title.siblings.length ? <AllDiscs title={title} siblings={title.siblings} /> : null}
      {shelf.length ? <Related title={title} related={shelf} /> : null}
      <ChosenBar />
    </FormatChoice>
  );
}

/** Only what a button and a spine need goes to the browser. */
function toCard(title: TitleCard): TitleCard {
  const { id, slug, name, kind, year, rating, runtimeMinutes, posterKey, posterColor, comingSoon, releaseDate, discLabel, discs } = title;
  return { id, slug, name, kind, year, rating, runtimeMinutes, posterKey, posterColor, comingSoon, releaseDate, discLabel, discs, synopsis: null };
}

function BackLink({ title }: { title: TitleDetail }) {
  const [href, label] = title.comingSoon ? [COMING_SOON, "Coming soon"] : title.kind === "show" ? [SHOWS, "Shows"] : [MOVIES, "Movies"];
  return <p className="title-back"><Link href={href} prefetch={false}>{label}</Link></p>;
}

function ComingSoon({ day }: { day: string | null }) {
  return (
    <p className="title-soon">
      <strong>{day ? `Coming ${dayText(day)}` : "Coming soon"}</strong>
      {day ? "You can rent it from that day. Add it to your queue now." : "The release date is not set yet. You can already add it to your queue."}
    </p>
  );
}

function Beside({ label, discs }: { label: string; discs: TitleCard[] }) {
  return (
    <ul className="title-season" aria-label={label}>
      {discs.map((disc) => (
        <li key={disc.slug}>
          <Link href={`/product/${disc.slug}`} prefetch={false}>
            <Spine name={splitDiscLabel(disc.discLabel).disc || disc.name} format={disc.discs[0]?.format ?? "Blu-Ray"} color={disc.posterColor} />
            {disc.discLabel ? <span className="sr-only">, {disc.name}, {splitDiscLabel(disc.discLabel).season}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Dimmed behind the text: on a phone the small file is enough. */
const BACKDROP_SIZES = "(max-width: 899px) 210px, 100vw";

function Backdrop({ id }: { id: string }) {
  return (
    <picture className="title-backdrop" aria-hidden="true">
      <source type="image/avif" srcSet={backdropSrcSet(id, "avif")} sizes={BACKDROP_SIZES} />
      <img src={backdropUrl(id, 1280)} srcSet={backdropSrcSet(id, "webp")} sizes={BACKDROP_SIZES} alt="" width={1280} height={720} decoding="async" />
    </picture>
  );
}

function Related({ title, related }: { title: TitleDetail; related: TitleCard[] }) {
  const faceOut = new Set(related.filter((_, index) => index % 4 === 0).map((item) => item.slug));
  return (
    <section className="title-related" aria-labelledby="related">
      <h2 id="related" className="ui-wrap ui-h2">{title.kind === "show" ? "More shows like this" : "More like this"}</h2>
      <Shelf titles={related} faceOut={faceOut} label={`Titles like ${title.name}`} sizes="(max-width: 800px) 170px, 16vw" />
    </section>
  );
}
