import Link from "next/link";
import type { TitleCard } from "@/lib/catalog/types";
import { QueueSlot } from "@/components/site/QueueSlot";
import { dayText, fullName, runtimeText, splitDiscLabel, stockNote } from "@/components/site/format";
import { FormatMark } from "@/components/ui/FormatMark";
import { Poster } from "@/components/ui/Poster";
import { PosterCard } from "@/components/ui/PosterCard";
import { Spine } from "@/components/ui/Shelf";

const GRID_SIZES = "(max-width: 480px) 45vw, (max-width: 899px) 24vw, 200px";

export function PosterGrid({ titles, heading }: { titles: TitleCard[]; heading?: "h2" | "h3" }) {
  return (
    <div className="ui-grid">
      {titles.map((title, index) => (
        <PosterCard key={title.slug} title={title} sizes={GRID_SIZES} heading={heading} priority={index === 0} note={stockNote(title)} action={<QueueSlot title={title} />} />
      ))}
    </div>
  );
}

export function TitleList({ titles }: { titles: TitleCard[] }) {
  return (
    <ul className="cat-list">
      {titles.map((title, index) => {
        const note = stockNote(title);
        return (
          <li key={title.slug}>
            <Poster posterKey={title.posterKey} color={title.posterColor} alt="" sizes="(max-width: 640px) 84px, 104px" priority={index < 2} />
            <div className="cat-list-text">
              <h2><Link href={`/product/${title.slug}`} prefetch={false}>{fullName(title)}</Link></h2>
              <p className="cat-facts">{title.discs.map((disc) => <FormatMark key={disc.format} format={disc.format} />)}<span>{[title.year, title.rating, runtimeText(title.runtimeMinutes)].filter(Boolean).join(", ")}</span></p>
              {title.synopsis ? <p className="cat-synopsis">{title.synopsis}</p> : null}
              {note ? <p className={title.comingSoon ? "cat-date" : "cat-out"}>{note}</p> : null}
            </div>
            <QueueSlot title={title} look="button" />
          </li>
        );
      })}
    </ul>
  );
}

/** The discs of one season together, in the order they are watched. */
export function groupSeasons(titles: TitleCard[]): { key: string; season: string; discs: TitleCard[] }[] {
  const groups = new Map<string, { key: string; season: string; discs: TitleCard[] }>();
  for (const title of titles) {
    const { season } = splitDiscLabel(title.discLabel);
    const key = `${title.name}|${season}`;
    if (!groups.has(key)) groups.set(key, { key, season, discs: [] });
    groups.get(key)!.discs.push(title);
  }
  for (const group of groups.values()) group.discs.sort((a, b) => splitDiscLabel(a.discLabel).order - splitDiscLabel(b.discLabel).order);
  return [...groups.values()];
}

/** A season as the box set it is: one front, a spine for every disc, and the discs to pick below. */
export function Seasons({ titles }: { titles: TitleCard[] }) {
  return (
    <ul className="cat-seasons">
      {groupSeasons(titles).map(({ key, season, discs }, index) => (
        <li key={key}><SeasonSet season={season} discs={discs} priority={index < 2} /></li>
      ))}
    </ul>
  );
}

export function SeasonSet({ season, discs, priority }: { season: string; discs: TitleCard[]; priority?: boolean }) {
  const first = discs[0]!;
  return (
    <article className="season">
      <div className="season-set" aria-hidden="true">
        <Poster posterKey={first.posterKey} color={first.posterColor} alt="" sizes="(max-width: 899px) 115px, 152px" priority={priority} />
        {discs.slice(0, 6).map((disc) => <Spine key={disc.slug} name={splitDiscLabel(disc.discLabel).disc || disc.name} format={disc.discs[0]?.format ?? "Blu-Ray"} color={disc.posterColor} />)}
      </div>
      <div className="season-text">
        <h2>{first.name}</h2>
        <p>{[season, first.year].filter(Boolean).join(", ")}</p>
        <ul>
          {discs.map((disc) => {
            const note = stockNote(disc);
            return (
              <li key={disc.slug}>
                <Link href={`/product/${disc.slug}`} prefetch={false}>
                  <span className="sr-only">{disc.name}, {season}, </span>
                  <b>{splitDiscLabel(disc.discLabel).disc || "Disc"}</b>
                  {disc.discs.map((option) => <FormatMark key={option.format} format={option.format} />)}
                  {note ? <small>{note}</small> : null}
                </Link>
                <QueueSlot title={disc} />
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

/** Coming soon: the date is what people come for, so it leads. */
export function ByMonth({ titles }: { titles: TitleCard[] }) {
  const months = new Map<string, TitleCard[]>();
  for (const title of titles) {
    const month = title.releaseDate?.slice(0, 7) ?? "";
    months.set(month, [...(months.get(month) ?? []), title]);
  }
  return [...months].map(([month, list], index) => (
    <section key={month || "later"} className="cat-month">
      <h2>{month ? new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" }) : "Release date to follow"}</h2>
      <div className="ui-grid">
        {list.map((title, place) => (
          <div key={title.slug} className="cat-soon">
            {title.releaseDate ? <p className="cat-day"><time dateTime={title.releaseDate}>{dayText(title.releaseDate, true)}</time></p> : null}
            <PosterCard title={title} sizes={GRID_SIZES} priority={index === 0 && place < 2} action={<QueueSlot title={title} />} />
          </div>
        ))}
      </div>
    </section>
  ));
}
