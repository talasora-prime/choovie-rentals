import Link from "next/link";
import { AddSeason } from "@/components/queue/AddSeason";
import { AddToQueue } from "@/components/queue/AddToQueue";
import { splitDiscLabel, stockNote } from "@/components/site/format";
import { FormatMark } from "@/components/ui/FormatMark";
import { Poster } from "@/components/ui/Poster";
import { Rest } from "@/components/ui/Rest";
import { Spine } from "@/components/ui/Spine";
import type { DiscFormat, TitleCard } from "@/lib/catalog/types";
import { groupSeasons } from "./group-seasons";

/** More than the first screen shows. */
const FIRST = 4;

/** A season as the box set it is: one front, a spine for every disc, and the discs to pick below. */
export function Seasons({ titles, format }: { titles: TitleCard[]; /** The one the list is filtered on. */ format?: DiscFormat }) {
  const sets = groupSeasons(titles).map(({ key, season, discs }, index) => (
    <li key={key}><SeasonSet season={season} discs={discs} format={format} priority={index < 2} /></li>
  ));
  return (
    <ul className="cat-seasons">
      {sets.slice(0, FIRST)}
      {sets.length > FIRST ? <Rest>{sets.slice(FIRST)}</Rest> : null}
    </ul>
  );
}

function SeasonSet({ season, discs: all, format, priority }: { season: string; discs: TitleCard[]; format?: DiscFormat; priority?: boolean }) {
  // The same objects for every button of the season: the page then carries them once.
  const discs = all.map((disc) => ({ ...disc, synopsis: null }));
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
                <AddToQueue title={disc} />
              </li>
            );
          })}
        </ul>
        {discs.length > 1 ? <AddSeason name={[first.name, season].filter(Boolean).join(", ")} discs={discs} format={format} /> : null}
      </div>
    </article>
  );
}
