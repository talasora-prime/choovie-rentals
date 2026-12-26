import { dayText, shortDay } from "@/lib/staff/format";

const [WIDTH, HEIGHT, TOP] = [600, 132, 14];

/** One column per day, drawn by the server. The table under it says the same in numbers. */
export function OrdersChart({ days }: { days: { day: string; n: number }[] }) {
  const most = Math.max(...days.map(({ n }) => n));
  if (most === 0) return <p className="st-dim">No orders in the last {days.length} days.</p>;
  const slot = WIDTH / days.length;
  const busiest = days.findLastIndex(({ n }) => n === most);
  const y = (n: number) => HEIGHT - (n / most) * (HEIGHT - TOP);
  const placed = days.filter(({ n }) => n > 0);
  const first = days[0]!.day;
  return (
    <>
      <figure className="st-chart">
        <p className="st-chart-top" style={{ left: `${((busiest + 0.5) / days.length) * 100}%` }} data-end={busiest > days.length - 4 ? "" : undefined} aria-hidden="true">{most}</p>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`Orders per day from ${dayText(first)} to today. The most on one day: ${most}, on ${dayText(days[busiest]!.day)}.`}>
          {days.map(({ day, n }, index) => (
            <g key={day}>
              <title>{`${n} on ${dayText(day)}`}</title>
              <rect className="st-chart-slot" x={index * slot} width={slot} height={HEIGHT} />
              {n > 0 ? <rect className="st-chart-bar" x={index * slot + 3} width={slot - 6} y={y(n)} height={HEIGHT - y(n)} /> : null}
            </g>
          ))}
        </svg>
        <figcaption aria-hidden="true"><span>{shortDay(first)}</span><span>Today</span></figcaption>
      </figure>
      <details className="st-more">
        <summary>Days with orders</summary>
        <table className="st-table">
          <thead><tr><th scope="col">Day</th><th scope="col" className="st-right">Orders</th></tr></thead>
          <tbody>{placed.toReversed().map(({ day, n }) => <tr key={day}><td>{dayText(day)}</td><td className="st-right st-num">{n}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}
