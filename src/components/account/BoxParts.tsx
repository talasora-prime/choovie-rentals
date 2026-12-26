import type { ReactNode } from "react";
import { FormatMark, Poster } from "@/components/ui";
import type { BoxView } from "@/lib/rentals/state";
import { boxDiscs, boxSteps, discNote } from "./box-words";
import { longDay, plural, shortDay, trackingUrl } from "./format";

/** Where the box is: five stations with the days that really happened. */
export function BoxRoute({ box }: { box: BoxView }) {
  return (
    <ol className="acc-route" aria-label={`Where box ${box.number} is`}>
      {boxSteps(box).map((step) => (
        <li key={step.label} data-state={step.state} aria-current={step.state === "now" || step.state === "half" ? "step" : undefined}>
          <span>{step.label}</span>
          {step.day ? <time dateTime={step.day}>{shortDay(new Date(step.day))}</time> : null}
        </li>
      ))}
    </ol>
  );
}

/** How to send a box back, in the three things you do. */
export function ReturnSteps({ box }: { box: BoxView }) {
  return (
    <ol className="acc-steps" aria-label="How to send your discs back">
      <li>Put all {plural(boxDiscs(box).length, "disc")} in the box they came in.</li>
      <li>Stick the return label over the shipping label.</li>
      <li>Close it with the tape strips and drop it in any blue USPS mailbox.</li>
    </ol>
  );
}

/** Keeps "disc 2" on one line, so the number never stands alone. */
const discName = (name: string) => name.replace(/ (\d+)$/, "\u00a0$1");

/** The discs of a box by name, order by order. */
export function DiscList({ box, reported }: { box: BoxView; reported: ReadonlySet<string> }) {
  const back = box.status === "closed";
  return (
    <div className="acc-orders">
      {box.orders.map((order) => (
        <section key={order.id} aria-label={`Order ${order.slot} of box ${box.number}`}>
          <div className="acc-order-head"><h3 className="ui-h3">Order {order.slot}</h3><p className="acc-muted">{plural(order.discs.length, "disc")}, placed {shortDay(order.placedAt)}</p></div>
          <ul className="acc-discs">
            {order.discs.map((disc) => {
              const note = discNote(disc, reported.has(disc.lineId), back) ?? (box.returns.partlyBack && !disc.checkedInAt ? "Still out" : null);
              return (
                <li key={disc.lineId}>
                  <Poster posterKey={disc.posterKey} color={disc.posterColor} alt="" sizes="48px" />
                  <div>
                    <p>{discName(disc.name)}</p>
                    <p className="acc-disc-facts"><FormatMark format={disc.format} />{note ? <span>{note}</span> : null}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;

/** Shipping facts of one box: only what is known. */
export function BoxFacts({ box }: { box: BoxView }) {
  const due = box.returns.dueDay;
  return (
    <dl className="acc-facts acc-facts-row">
      <Fact name="Shipping">{box.service === "priority" ? "USPS Priority Mail" : "USPS Ground Advantage"}</Fact>
      {box.trackingNumber ? <Fact name="Tracking to you"><Tracking number={box.trackingNumber} /></Fact> : null}
      {box.returnTrackingNumber ? <Fact name="Tracking to us"><Tracking number={box.returnTrackingNumber} /></Fact> : null}
      {due && box.status !== "closed" ? <Fact name="Return date">{longDay(due)}</Fact> : null}
    </dl>
  );
}

function Tracking({ number }: { number: string }) {
  return <a href={trackingUrl(number)} target="_blank" rel="noopener noreferrer" className="acc-link acc-number">{number}<span className="sr-only"> at USPS, opens in a new tab</span></a>;
}
