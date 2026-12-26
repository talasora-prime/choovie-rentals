import { FormatMark } from "@/components/ui/FormatMark";
import type { DiscFormat } from "@/lib/catalog/types";
import type { CopyStatus } from "@/lib/rentals/types";
import type { Tone } from "../parts";

export const COPY_TONE: Record<CopyStatus, Tone> = { available: "good", reserved: "plain", out: "plain", damaged: "warn", lost: "bad", sold: "plain", retired: "plain" };

export function partOf(title: { seasonNumber: number | null; discNumber: number | null }): string | null {
  if (title.seasonNumber === null) return null;
  return `Season ${title.seasonNumber}${title.discNumber === null ? "" : `, disc ${title.discNumber}`}`;
}

/** "3 of 4" per format: on the shelf, of all copies we still have. */
export function StockLine({ discs, low, soon = false }: { discs: { format: DiscFormat; copies: number; available: number }[]; low: number; /** Not released yet, so no copies is no problem. */ soon?: boolean }) {
  if (discs.length === 0) return <span className="st-dim">No disc yet</span>;
  return (
    <ul className="cat-stock">
      {discs.map(({ format, copies, available }) => (
        <li key={format} data-level={soon ? "ok" : available === 0 ? "none" : available <= low ? "low" : "ok"}>
          <FormatMark format={format} />
          {copies === 0 ? <span>{soon ? "no copies yet" : <b>no copies</b>}</span> : <span className="st-num"><b>{available}</b> of {copies}</span>}
        </li>
      ))}
    </ul>
  );
}
