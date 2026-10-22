import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Mail, ArrowUp, Scale } from "lucide-react";
import { LegalToc, type TocItem } from "./LegalToc";

const SUPPORT_EMAIL = "customersupport@choovierentals.com";

export function LegalPage({
  title,
  crumb,
  intro,
  toc,
  closing,
  children,
}: {
  title: string;
  crumb: string;
  intro: string;
  toc: TocItem[];
  closing: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="shell py-10 sm:py-14">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <ol className="flex items-center justify-center gap-2 lg:justify-start">
          <li>
            <Link href="/" className="hover:text-gold">Home</Link>
          </li>
          <li aria-hidden="true"><ChevronRight size={12} /></li>
          <li aria-current="page" className="text-white">{crumb}</li>
        </ol>
      </nav>

      <h1 className="mt-6 text-center text-3xl font-bold uppercase tracking-tight sm:text-5xl">{title}</h1>
      <p className="mx-auto mt-8 max-w-3xl rounded-xl border border-line bg-panel/60 p-5 text-center leading-7 text-white/80">
        {intro}
      </p>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-12">
            <LegalToc items={toc} />
            <div className="rounded-xl border border-line bg-panel/60 p-4 max-lg:text-center lg:p-5">
              <p className="flex items-center gap-2 text-sm font-semibold max-lg:justify-center">
                <Scale size={16} className="text-gold" aria-hidden="true" /> Legal Department
                </p>
                <p className="mt-2 text-xs leading-5 text-muted">
                Have specific questions regarding our subscriber terms?
                </p>
                <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="mt-3 block text-[11px] font-medium tracking-tight text-gold underline [overflow-wrap:anywhere]"
                >
                {SUPPORT_EMAIL}
                </a>
            </div>
        </aside>

        <div className="min-w-0 space-y-6">
          {children}
          <section
            id="contact"
            aria-labelledby="contact-heading"
            className="scroll-mt-24 rounded-2xl border border-gold/40 bg-night p-6 shadow-2xl sm:p-8"
          >
            <h2 id="contact-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gold">
              <Mail size={16} aria-hidden="true" /> Subscriber Agreement &amp; Inquiries
            </h2>

            <p className="mt-4 leading-7 text-white/90 [overflow-wrap:anywhere]">{closing}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="btn w-full items-center !justify-center text-center uppercase tracking-wide sm:w-auto"
              >
                <Mail size={16} aria-hidden="true" /> Contact support team
              </a>
              <a href="#top" className="btn-outline w-full !justify-center text-center sm:w-auto">
                <ArrowUp size={16} aria-hidden="true" /> Back to top
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
