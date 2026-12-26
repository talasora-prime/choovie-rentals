"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { FormatMark, Poster } from "@/components/ui";
import { discName, type DiscView } from "@/lib/queue/disc-view";
import "./queue-board.css";

/** Discs that are in stock, to complete an order that is short of some. */
export function OnTheShelf({ discs, where, busy, onAdd }: { discs: DiscView[]; /** "queue" or "order", for the button's name. */ where: string; busy?: boolean; /** The button goes away with its disc: `next` are the places for the focus. */ onAdd: (disc: DiscView, next: string[]) => void }) {
  if (discs.length === 0) return null;
  return (
    <section className="qb-shelf" aria-labelledby="on-the-shelf">
      <h2 id="on-the-shelf" className="ui-h3">On the shelf now</h2>
      <ul>
        {discs.map((disc, index) => (
          <li key={disc.discId} className="ui-card">
            <Poster posterKey={disc.posterKey} color={disc.posterColor} alt="" sizes="130px" />
            <p className="ui-card-name"><Link href={`/product/${disc.slug}`} prefetch={false}>{disc.name}</Link></p>
            <p className="ui-card-facts"><FormatMark format={disc.format} />{disc.discLabel ? <span>{disc.discLabel}</span> : null}</p>
            <button type="button" className="ui-card-action qb-add" aria-disabled={busy || undefined} onClick={() => { if (!busy) onAdd(disc, [`.qb-shelf li:nth-child(${index + 1}) .qb-add`, ".qb-shelf li:last-child .qb-add"]); }} aria-label={`Add ${discName(disc)} to your ${where}`}><Plus aria-hidden="true" size={22} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
