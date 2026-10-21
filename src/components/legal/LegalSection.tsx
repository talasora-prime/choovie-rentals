import type { ReactNode } from "react";

export function LegalSection({
  id,
  n,
  title,
  children,
}: {
  id: string;
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="scroll-mt-24 rounded-2xl border border-line bg-panel/50 p-5 sm:p-8"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-lg border border-gold/30 bg-gold/10 text-sm font-bold text-gold"
        >
          {n}
        </span>
        <h2 id={`${id}-heading`} className="text-xl font-bold sm:text-2xl">{title}</h2>
      </div>
      <div className="mt-5 space-y-4 leading-7 text-white/80">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="space-y-3">{children}</ul>;
}

export function LegalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-line/60 bg-panel/40 p-4">
      <span aria-hidden="true" className="mt-2.5 size-2 shrink-0 rounded-full bg-gold" />
      <p>
        <strong className="font-semibold text-white">{label}:</strong> {children}
      </p>
    </li>
  );
}