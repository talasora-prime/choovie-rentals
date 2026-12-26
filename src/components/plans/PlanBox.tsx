import { formatTone } from "@/components/ui/FormatMark";
import type { TitleCard } from "@/lib/catalog/types";
import type { Plan } from "@/lib/plans";
import { boxesPerMonth, ORDERS_PER_BOX } from "@/lib/rentals/rules";

export type SpineDisc = Pick<TitleCard, "slug" | "name" | "posterColor" | "discs">;

const range = (n: number) => Array.from({ length: n }, (_, index) => index);

/** The boxes of one month, open at the front: one spine for every disc, one part for every order. A drawing, so hidden from screen readers. */
export function PlanBoxes({ plan, discs }: { plan: Plan; discs: SpineDisc[] }) {
  const size = plan.atATime;
  return (
    <div className="pl-boxes" aria-hidden="true">
      {range(boxesPerMonth(plan)).map((box) => (
        <div key={box} className="pl-box">
          {range(ORDERS_PER_BOX).map((slot) => {
            const order = box * ORDERS_PER_BOX + slot;
            return (
              <div key={slot} className="pl-order">
                <div className="pl-spines">
                  {range(size).map((place) => {
                    const disc = discs[(order * size + place) % Math.max(1, discs.length)];
                    return (
                      <span key={place} style={{ backgroundColor: disc?.posterColor }}>
                        <i className={`ui-mark-${formatTone[disc?.discs[0]?.format ?? "Blu-Ray"]}`} />
                        <b>{disc?.name}</b>
                      </span>
                    );
                  })}
                </div>
                <p>Order {order + 1}</p>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
