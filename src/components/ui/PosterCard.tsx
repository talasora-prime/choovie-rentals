import Link from "next/link";
import type { TitleCard } from "@/lib/catalog/types";
import { FormatMark } from "./FormatMark";
import { Poster } from "./Poster";

/** A title in a grid. The whole card is the link; `action` (add to queue) sits on the poster and stays its own button. */
export function PosterCard({ title, sizes, priority, action, note, heading: Heading = "h3" }: { title: TitleCard; sizes: string; priority?: boolean; action?: React.ReactNode; note?: string; heading?: "h2" | "h3" }) {
  return (
    <article className="ui-card">
      <Poster posterKey={title.posterKey} color={title.posterColor} alt="" sizes={sizes} priority={priority} />
      <Heading className="ui-card-name">
        <Link href={`/product/${title.slug}`} prefetch={false}>
          {title.name}
          {title.discLabel ? <span className="ui-card-disc">{title.discLabel}</span> : null}
        </Link>
      </Heading>
      <p className="ui-card-facts">
        {title.discs.map((disc) => (
          <FormatMark key={disc.format} format={disc.format} />
        ))}
        {title.year ? <span>{title.year}</span> : null}
      </p>
      {note ? <p className={title.comingSoon ? "ui-card-note ui-card-soon" : "ui-card-note"}>{note}</p> : null}
      {action ? <div className="ui-card-action">{action}</div> : null}
    </article>
  );
}
