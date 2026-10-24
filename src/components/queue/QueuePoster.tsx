import type { QueueRow } from "./types";

export function QueuePoster({ item, className = "" }: { item: Pick<QueueRow, "name" | "poster" | "posterSrc">; className?: string }) {
  if (item.posterSrc) {
    return <img src={item.posterSrc} alt="" className={`rounded-md object-cover ${className}`} />;
  }
  const [from, to] = item.poster ?? ["#2a2552", "#0c0828"];
  return (
    <span className={`flex items-end rounded-md p-2 text-xs font-semibold ${className}`} style={{ background: `linear-gradient(160deg, ${from}, ${to})` }}>
      {item.name}
    </span>
  );
}
