export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="ui-skeleton-card">
        <i style={{ width: 240, height: 34, marginTop: 0 }} />
        {Array.from({ length: 9 }, (_, index) => <i key={index} style={{ width: "100%", height: 30, marginTop: index === 0 ? 34 : 14 }} />)}
      </div>
    </div>
  );
}
