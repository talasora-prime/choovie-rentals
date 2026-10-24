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
  help,
  backLabel,
  closing,
  children,
}: {
  title: string;
  crumb: string;
  intro: string;
  toc: TocItem[];
  help: string;
  backLabel: string;
  closing: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="shell py-7 lg:py-14">
      <nav aria-label="Breadcrumb" className="hidden text-xs text-muted lg:block">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/" className="hover:text-gold">Home</Link>
          </li>
          <li aria-hidden="true"><ChevronRight size={12} /></li>
          <li aria-current="page" className="text-white">{crumb}</li>
        </ol>
      </nav>

      <h1 className="text-center text-3xl font-bold uppercase tracking-tight lg:mt-6 lg:text-5xl">{title}</h1>
      <p className="mx-auto mt-6 max-w-3xl rounded-xl border border-line bg-panel/60 px-[17px] py-4 text-center text-xs leading-5 text-white/80 lg:mt-8 lg:p-5 lg:text-base lg:leading-7">
        {intro}
      </p>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:mt-12 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-12">
          <div className="min-w-0 rounded-xl border border-line bg-panel/90 p-3 lg:p-5">
            <LegalToc items={toc} />
            <div className="-mx-2 mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border border-line bg-panel/60 px-2.5 py-[13px] lg:hidden">
              <p className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-semibold text-white/80">
                <Mail size={16} className="text-gold" aria-hidden="true" /> Legal inquiries?
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="whitespace-nowrap text-[11px] tracking-tight text-gold underline"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
          <div className="hidden rounded-xl border border-line bg-panel/60 p-5 lg:block">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Scale size={16} className="text-gold" aria-hidden="true" /> Legal Department
            </p>
            <p className="mt-2 text-xs leading-5 text-muted">{help}</p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-3 block text-[11px] font-medium tracking-tight text-gold underline [overflow-wrap:anywhere]"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </aside>

        <div className="min-w-0 space-y-4 lg:space-y-6">
          {children}
          <section
            id="contact"
            aria-labelledby="contact-heading"
            className="scroll-mt-24 rounded-2xl border border-gold/40 bg-night p-5 shadow-2xl lg:p-8"
          >
            <h2 id="contact-heading" className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gold">
              <Mail size={16} aria-hidden="true" /> Subscriber Agreement &amp; Inquiries
            </h2>

            <p className="mt-4 text-sm leading-6 text-white/90 [overflow-wrap:anywhere] lg:text-base lg:leading-7">{closing}</p>
            <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:flex-wrap">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="btn w-full items-center !justify-center text-center uppercase tracking-wide lg:w-auto"
              >
                <Mail size={16} aria-hidden="true" /> Contact support team
              </a>
              <a href="#top" className="btn-outline w-full !justify-center text-center lg:w-auto">
                <ArrowUp size={16} aria-hidden="true" /> {backLabel}
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
