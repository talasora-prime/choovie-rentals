import type { DiscFormat } from "@/lib/catalog/types";
import { formatTone } from "./FormatMark";
import { Poster } from "./Poster";

export type BoxItem = { key: string; name: string; format: DiscFormat; posterKey: string | null; posterColor: string | null };
export type BoxOrderView = {
  title: string;
  /** Slots in this order: 6 or 8. */
  size: number;
  discs: BoxItem[];
  /** Short state at the right, such as "4 of 6" or "Placed". */
  note: string;
};

/** The member's box seen from above, with a place for every disc. Only for the plan's box (docs/DESIGN.md). */
export function BoxTray({ orders, label, onEmptyHref }: { orders: BoxOrderView[]; label: string; onEmptyHref?: string }) {
  return (
    <section className="ui-box" aria-label={label}>
      <div className="ui-box-flap" aria-hidden="true" />
      <div className="ui-box-wall">
        <div className="ui-box-floor">
          {orders.map((order) => (
            <div key={order.title} className="ui-box-order">
              <p className="ui-box-head">
                <strong>{order.title}</strong>
                <span>{order.note}</span>
              </p>
              <ol className="ui-box-slots" data-size={order.size}>
                {order.discs.map((disc) => (
                  <li key={disc.key} className="ui-box-disc" title={disc.name}>
                    <Poster posterKey={disc.posterKey} color={disc.posterColor} alt={disc.name} sizes="(max-width: 800px) 22vw, 110px" />
                  </li>
                ))}
                {Array.from({ length: Math.max(0, order.size - order.discs.length) }, (_, index) => (
                  <li key={`empty-${index}`} className="ui-box-empty">
                    {onEmptyHref && index === 0 ? <a href={onEmptyHref} aria-label={`Add a disc to ${order.title}`}>+</a> : <span aria-hidden="true">{order.discs.length + index + 1}</span>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The same box, small: discs stand in it like on the shelf. For the cart, checkout and account. */
export function BoxMeter({ orders, label }: { orders: BoxOrderView[]; label: string }) {
  const text = orders.map((order) => `${order.title}: ${order.note}`).join(". ");
  return (
    <div className="ui-meter" role="img" aria-label={`${label}. ${text}`}>
      {orders.map((order) => (
        <span key={order.title} className="ui-meter-order">
          {Array.from({ length: order.size }, (_, index) => {
            const disc = order.discs[index];
            return (
              <span key={index} className={disc ? "ui-meter-disc" : "ui-meter-empty"} style={disc ? { backgroundColor: disc.posterColor ?? "#3a3468" } : undefined}>
                {disc ? <i className={`ui-mark-${formatTone[disc.format]}`} /> : null}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}
