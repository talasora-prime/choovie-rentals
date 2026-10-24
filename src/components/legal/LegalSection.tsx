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
      className="scroll-mt-24 rounded-2xl border border-line bg-panel/50 p-4 lg:p-8"
    >
      <div className="flex items-center gap-2.5 lg:gap-3">
        <span
          aria-hidden="true"
          className="grid size-6 shrink-0 place-items-center rounded-lg border border-gold/30 bg-gold/10 text-xs font-bold text-gold lg:size-8 lg:text-sm"
        >
          {n}
        </span>
        <h2 id={`${id}-heading`} className="text-base font-bold leading-6 lg:text-2xl lg:leading-8">{title}</h2>
      </div>
      <div className="mt-4 space-y-3 text-sm leading-6 text-white/80 lg:mt-5 lg:space-y-4 lg:text-base lg:leading-7">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="space-y-3">{children}</ul>;
}

export function LegalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-line/60 bg-white/[0.04] p-4">
      <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-gold lg:mt-2.5 lg:size-2" />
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