import Link from "next/link";
import type { DiscFormat, TitleCard } from "@/lib/catalog/types";
import { formatTone } from "./FormatMark";
import { FORMAT_MARK } from "@/lib/catalog/types";
import { posterUrl } from "@/lib/media";
import { Poster } from "./Poster";
import { ShelfArrows } from "./ShelfArrows";

/** The side of a disc case: format on top, title running down, in a colour taken from the poster. */
export function Spine({ name, format, color }: { name: string; format: DiscFormat; color: string | null }) {
  return (
    <span className="ui-spine" style={{ backgroundColor: color ?? undefined }}>
      <span className={`ui-spine-mark ui-mark-${formatTone[format]}`}>{FORMAT_MARK[format]}</span>{" "}
      <span className="ui-spine-name">{name}</span>
    </span>
  );
}

/** One disc case, spine and front. Used large on the title page. */
export function DiscCase({ title, format, sizes, priority }: { title: Pick<TitleCard, "name" | "posterKey" | "posterColor">; format: DiscFormat; sizes: string; priority?: boolean }) {
  return (
    <span className="ui-case">
      <span aria-hidden="true" className="contents">
        <Spine name={title.name} format={format} color={title.posterColor} />
      </span>
      <Poster posterKey={title.posterKey} color={title.posterColor} alt={`${title.name} poster`} sizes={sizes} priority={priority} />
    </span>
  );
}

/**
 * Discs standing on a shelf. Those in `faceOut` (slugs) show their front, the others only their spine and turn to you when pointed at.
 * It scrolls sideways when it is wider than the screen. `sizes` says how wide a front is shown. The first `priority` fronts load at once.
 */
export function Shelf({ titles, faceOut, label, sizes, priority = 0 }: { titles: TitleCard[]; faceOut: ReadonlySet<string>; label: string; sizes: string; priority?: number }) {
  let fronts = 0;
  return (
    <div className="ui-shelf">
      <ul className="ui-shelf-row" aria-label={label} tabIndex={0}>
        {titles.map((title) => {
          const front = faceOut.has(title.slug);
          if (front) fronts += 1;
          return (
            <li key={title.slug} className={front ? "ui-disc ui-disc-front" : "ui-disc"}>
              <Link href={`/product/${title.slug}`} prefetch={false}>
                <Spine name={title.name} format={title.discs[0]?.format ?? "Blu-Ray"} color={title.posterColor} />
                {title.discLabel ? <span className="sr-only">, {title.discLabel}</span> : null}
                {front ? (
                  <Poster posterKey={title.posterKey} color={title.posterColor} alt="" sizes={sizes} priority={fronts <= priority} />
                ) : (
                  <span className="ui-peek" style={{ backgroundColor: title.posterColor }} aria-hidden="true"><img src={posterUrl(title.posterKey, 240)} alt="" width={240} height={360} loading="lazy" /></span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="ui-ledge" aria-hidden="true" />
      <ShelfArrows />
    </div>
  );
}
