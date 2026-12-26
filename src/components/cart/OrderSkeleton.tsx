import "./cart.css";

/** The shape of the cart and the checkout while they are on the way. */
export function OrderSkeleton() {
  return (
    <div className="od-wait" role="status">
      <span className="sr-only">Loading</span>
      <i className="od-wait-title" />
      <div>{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</div>
      <i className="od-wait-side" />
    </div>
  );
}
