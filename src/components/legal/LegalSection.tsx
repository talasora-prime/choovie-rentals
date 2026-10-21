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
      <div className="flex items-center gap-3 max-lg:flex-col max-lg:text-center">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-lg border border-gold/30 bg-gold/10 text-sm font-bold text-gold"
        >
          {n}
        </span>
        <h2 id={`${id}-heading`} className="text-xl font-bold sm:text-2xl">{title}</h2>
      </div>
      <div className="mt-5 space-y-4 leading-7 text-white/80 max-lg:text-center">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="space-y-3">{children}</ul>;
}

export function LegalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-line/60 bg-white/[0.04] p-4 max-lg:flex-col max-lg:items-center max-lg:gap-2 max-lg:text-center">
      <span aria-hidden="true" className="mt-2.5 size-2 shrink-0 rounded-full bg-gold max-lg:mt-0" />
      <p className="min-w-0 [overflow-wrap:anywhere]">
        <strong className="font-semibold text-white">{label}:</strong> {children}
      </p>
    </li>
  );
}

export function LegalText({
  children,
  mobileOnly = false,
}: {
  children: ReactNode;
  mobileOnly?: boolean;
}) {
  const box = mobileOnly
    ? "max-lg:rounded-xl max-lg:border max-lg:border-line/60 max-lg:bg-white/[0.04] max-lg:p-4"
    : "rounded-xl border border-line/60 bg-white/[0.04] p-4 sm:p-5";
  return <div className={`space-y-4 ${box}`}>{children}</div>;
}