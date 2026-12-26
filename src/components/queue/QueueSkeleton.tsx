import "./queue-board.css";

/** The shape of the queue while it is on the way. */
export function QueueSkeleton() {
  return (
    <div className="qb-wait" role="status">
      <span className="sr-only">Loading</span>
      <i className="qb-wait-title" />
      <i className="qb-wait-box" />
      <div>{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</div>
    </div>
  );
}
