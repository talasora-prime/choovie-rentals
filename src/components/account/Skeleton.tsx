/** The shape of an account page while its data is on the way. */
export function AccountSkeleton({ box = false }: { box?: boolean }) {
  return (
    <div className="acc-wait" role="status">
      <span className="sr-only">Loading</span>
      <i className="acc-wait-title" /><i /><i />
      {box ? <i className="acc-wait-box" /> : <><i className="acc-wait-row" /><i className="acc-wait-row" /></>}
    </div>
  );
}
