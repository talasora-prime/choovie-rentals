import Link from "next/link";
import { BoxMeter } from "@/components/ui";
import type { BoxView } from "@/lib/rentals/state";
import { SUPPORT_EMAIL } from "@/lib/support";
import { BoxActions, type BoxActionSet } from "./BoxActions";
import { BoxFacts, BoxRoute, DiscList, ReturnSteps } from "./BoxParts";
import { boxDiscs, boxWords, trayOrders } from "./box-words";
import { plural, tableDay } from "./format";

/** One box the member has not finished with, with everything about it. */
export function BoxSection({ box, reported, actions }: { box: BoxView; reported: ReadonlySet<string>; actions: BoxActionSet }) {
  const words = boxWords(box);
  const late = words.tone === "warn" || words.tone === "bad";
  return (
    <section id={`box-${box.number}`} className="acc-box" aria-labelledby={`box-${box.number}-title`}>
      <div className="acc-box-head">
        <div>
          <h2 id={`box-${box.number}-title`} className="acc-h2" data-tone={words.tone}>{words.label}</h2>
          <p className="acc-lede">{words.text}</p>
          <p className="acc-muted">Box {box.number}, {plural(boxDiscs(box).length, "disc")}</p>
        </div>
        <div className="acc-buttons"><BoxActions box={box} reported={reported} actions={actions} /></div>
      </div>
      <BoxRoute box={box} />
      {late && box.status === "delivered" ? <ReturnSteps box={box} /> : null}
      <BoxFacts box={box} />
      <DiscList box={box} reported={reported} />
      {box.shippedAt ? null : <p className="acc-muted">Need to change an order in this box? Email <a href={`mailto:${SUPPORT_EMAIL}`} className="acc-link">{SUPPORT_EMAIL}</a> before it ships.</p>}
    </section>
  );
}

/** Other boxes on the overview, one line each. */
export function BoxRows({ boxes }: { boxes: BoxView[] }) {
  return (
    <ul className="acc-rows">
      {boxes.map((box) => {
        const words = boxWords(box);
        return (
          <li key={box.id}>
            <Link prefetch={false} href={`/my-account/orders#box-${box.number}`} className="acc-row">
              <BoxMeter orders={trayOrders(box, box.discsPerOrder)} label={`Box ${box.number}`} />
              <span><strong data-tone={words.tone}>{words.label}</strong><span>Box {box.number}</span></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Finished boxes, closed until you open one. */
export function PastBoxes({ boxes, moreHref }: { boxes: BoxView[]; moreHref: string | null }) {
  return (
    <>
      <ul className="acc-past">
        {boxes.map((box) => {
          const words = boxWords(box);
          return (
            <li key={box.id}>
              <details>
                <summary>
                  <BoxMeter orders={trayOrders(box, box.discsPerOrder)} label={`Box ${box.number}`} />
                  <span className="acc-past-words">
                    <strong>Box {box.number}</strong>
                    <span data-tone={words.tone === "bad" ? "bad" : undefined}>{words.label}{box.closedAt ? ` ${tableDay(box.closedAt)}` : ""}</span>
                  </span>
                  <span className="acc-past-count">{plural(boxDiscs(box).length, "disc")}</span>
                </summary>
                <div className="acc-past-open">
                  {words.text !== "All discs are back. Thank you." ? <p className="acc-lede">{words.text}</p> : null}
                  <BoxFacts box={box} />
                  <DiscList box={box} reported={new Set()} />
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {moreHref ? <p><Link prefetch={false} href={moreHref} scroll={false} className="acc-link">Show older boxes</Link></p> : null}
    </>
  );
}
