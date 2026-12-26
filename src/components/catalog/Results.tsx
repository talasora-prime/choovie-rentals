import Link from "next/link";
import type { TitleCard } from "@/lib/catalog/types";
import { QueueSlot } from "@/components/site/QueueSlot";
import { dayText, fullName, runtimeText, stockNote } from "@/components/site/format";
import { FormatMark } from "@/components/ui/FormatMark";
import { Poster } from "@/components/ui/Poster";
import { PosterCard } from "@/components/ui/PosterCard";
import { Rest } from "@/components/ui/Rest";

const GRID_SIZES = "(max-width: 480px) 45vw, (max-width: 899px) 24vw, 200px";

/** Two rows on a wide screen, six on a phone. */
const FIRST = 12;

export function PosterGrid({ titles, heading }: { titles: TitleCard[]; heading?: "h2" | "h3" }) {
  const cards = titles.map((title, index) => (
    <PosterCard key={title.slug} title={title} sizes={GRID_SIZES} heading={heading} priority={index === 0} note={stockNote(title)} action={<QueueSlot title={title} />} />
  ));
  return (
    <div className="ui-grid">
      {cards.slice(0, FIRST)}
      {cards.length > FIRST ? <Rest>{cards.slice(FIRST)}</Rest> : null}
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
