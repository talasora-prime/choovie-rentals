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
      className="scroll-mt-24 rounded-2xl border border-[#222d56] bg-[rgba(11,15,36,0.5)] p-5 shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] sm:p-7 md:p-8"
    >
      <div className="flex items-center gap-3 max-xl:flex-col max-xl:text-center">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-lg border border-[rgba(217,155,67,0.3)] bg-[rgba(217,155,67,0.1)] text-sm font-bold leading-5 text-[#d99b43]"
        >
          {n}
        </span>
        <h2
          id={`${id}-heading`}
          className="font-[family-name:var(--font-sora)] text-xl font-bold leading-7 tracking-[0.5px] text-white sm:text-2xl sm:leading-8 sm:tracking-[0.6px]"
        >
          {title}
        </h2>
      </div>
      <div className="mt-6 space-y-4 text-base leading-[26px] text-[#cbd5e1] max-xl:text-center">{children}</div>
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="space-y-4">{children}</ul>;
}

export function LegalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-xl border border-[rgba(34,45,86,0.5)] bg-[rgba(17,23,54,0.4)] p-4 max-xl:flex-col max-xl:items-center max-xl:gap-2 max-xl:text-center">
      <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-[#d99b43] max-xl:mt-0" />
      <p className="min-w-0 text-base leading-[26px] text-[#cbd5e1] [overflow-wrap:anywhere]">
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
    ? "max-xl:rounded-xl max-xl:border max-xl:border-[rgba(34,45,86,0.5)] max-xl:bg-[rgba(17,23,54,0.4)] max-xl:p-4"
    : "rounded-xl border border-[rgba(34,45,86,0.5)] bg-[rgba(17,23,54,0.4)] p-4 sm:p-5";
  return <div className={`space-y-4 ${box}`}>{children}</div>;
}
