import { ClipboardList } from "lucide-react";

/**
 * A page that is still a Planka card. Shows the card's name and its Done when line,
 * so whoever picks it up knows exactly what finished looks like.
 */
export function CardStub({ title, card, doneWhen, later = false }: { title: string; card: string; doneWhen: string; later?: boolean }) {
  return (
    <section className="shell py-16">
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="mt-8 max-w-2xl rounded-lg border border-dashed border-gold/60 bg-panel p-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-gold">
          <ClipboardList size={18} aria-hidden="true" />
          {later ? "After launch" : "MVP"} card: {card}
        </p>
        <p className="mt-3 text-muted">
          <span className="font-semibold text-white">Done when:</span> {doneWhen}
        </p>
      </div>
    </section>
  );
}
