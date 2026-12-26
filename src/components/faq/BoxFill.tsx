import { BoxMeter, type BoxOrderView } from "@/components/ui/Box";
import { dollars, plans } from "@/lib/plans";

// Spine colours for the drawing. They stand for any discs, so they have no names.
const COLORS = ["#7a2230", "#1f4f7a", "#5a4a1c", "#23563f", "#4b2f6b", "#7a4a1e", "#2b3f66", "#6b2f55"];
const example = plans[0]!;

function order(title: string, placed: boolean): BoxOrderView {
  const discs = placed ? COLORS.slice(0, example.atATime) : [];
  return {
    title,
    size: example.atATime,
    note: placed ? "placed" : "not placed yet",
    discs: discs.map((posterColor, index) => ({ key: String(index), name: "", format: index % 3 === 0 ? "4K UHD" : "Blu-Ray", posterKey: null, posterColor })),
  };
}

/** How two orders fill one box, drawn with the same small box members see in their cart. */
export function BoxFill() {
  return (
    <ol className="faq-fill" aria-label="How two orders fill a box">
      <li>
        <BoxMeter label="Example box" orders={[order("Order 1", true), order("Order 2", false)]} />
        <p><strong>You place order 1.</strong> Your discs are waiting for the second order.</p>
      </li>
      <li>
        <BoxMeter label="Example box" orders={[order("Order 1", true), order("Order 2", true)]} />
        <p><strong>You place order 2.</strong> The box is full, and we ship both orders together.</p>
      </li>
      <li>
        <p>This box is from {example.name}, {dollars(example.priceCents)} a month: {example.ordersPerMonth} orders of {example.atATime} discs in 1 box.</p>
      </li>
    </ol>
  );
}
