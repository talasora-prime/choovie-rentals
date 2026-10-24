import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Mail, ArrowUp, Scale } from "lucide-react";
import { LegalToc, type TocItem } from "./LegalToc";

const SUPPORT_EMAIL = "customersupport@choovierentals.com";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ce9143]";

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
    <div className="shell py-8 font-[family-name:var(--font-libre)] sm:py-10 md:py-12 xl:py-10">
      <header className="border-b border-[rgba(34,45,86,0.6)] pb-8 md:pb-10">
        <nav aria-label="Breadcrumb" className="font-[family-name:var(--font-sora)] text-xs leading-4 text-[#94a3b8]">
          <ol className="flex items-center justify-center gap-2 lg:justify-start">
            <li>
              <Link
                href="/"
                className={`rounded-sm transition-colors duration-200 ease-out hover:text-[#ce9143] motion-reduce:transition-none ${focusRing}`}
              >
                Home
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight size={12} />
            </li>
            <li aria-current="page" className="text-white">
              {crumb}
            </li>
          </ol>
        </nav>

        <h1 className="mt-6 text-center font-[family-name:var(--font-sora)] text-[28px] font-bold uppercase leading-9 tracking-[-0.6px] text-white sm:text-4xl sm:leading-10 md:mt-8 md:text-[40px] md:leading-[44px] xl:mt-8 xl:text-5xl xl:leading-[48px] xl:tracking-[-1.2px]">
          {title}
        </h1>
        <p className="mx-auto mt-6 max-w-[896px] rounded-xl border border-[rgba(34,45,86,0.8)] bg-[rgba(11,15,36,0.6)] p-4 text-center text-base leading-7 text-[#cbd5e1] md:mt-8 md:p-5 md:text-lg md:leading-7 xl:p-[22px]">
          {intro}
        </p>
      </header>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 md:mt-10 md:gap-8 xl:mt-12 xl:grid-cols-[minmax(0,17.125rem)_minmax(0,1fr)] xl:items-start xl:gap-10">
        <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 xl:sticky xl:top-12 xl:w-[17.125rem] xl:self-start">
          <LegalToc items={toc} />
          <div className="rounded-xl border border-[rgba(34,45,86,0.8)] bg-gradient-to-br from-[#111736] to-[#0b0f24] p-4 max-xl:text-center xl:p-5">
            <p className="flex items-center gap-2 font-[family-name:var(--font-sora)] text-sm font-semibold leading-5 text-white max-xl:justify-center">
              <Scale size={16} className="text-[#d99b43]" aria-hidden="true" /> Legal Department
            </p>
            <p className="mt-2 text-xs leading-[19.5px] text-[#94a3b8]">
              Have specific questions regarding our subscriber terms?
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className={`mt-3 block rounded-sm text-xs font-medium leading-4 tracking-tight text-[#d99b43] underline decoration-solid underline-offset-2 transition-colors duration-200 ease-out hover:text-[#feba55] motion-reduce:transition-none [overflow-wrap:anywhere] ${focusRing}`}
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </aside>

        <div className="min-w-0 space-y-10 xl:max-w-[56.328rem]">
          {children}
          <section
            id="contact"
            aria-labelledby="contact-heading"
            className="scroll-mt-24 rounded-2xl border border-[#ce9143]/40 bg-[#090e22] p-5 shadow-[0px_10px_15px_-3px_rgba(0,0,0,0.1),0px_4px_6px_-4px_rgba(0,0,0,0.1)] transition-[border-color,box-shadow] duration-200 ease-out motion-reduce:transition-none sm:p-7 md:p-8"
          >
            <h2
              id="contact-heading"
              className="flex items-center gap-2 font-[family-name:var(--font-sora)] text-xs font-bold uppercase tracking-[0.6px] text-[#d99b43] max-xl:justify-center"
            >
              <Mail size={16} aria-hidden="true" /> Subscriber Agreement &amp; Inquiries
            </h2>

            <p className="mt-4 text-base leading-[26px] text-[#cbd5e1] max-xl:text-center [overflow-wrap:anywhere]">{closing}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center xl:justify-start">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className={`btn w-full items-center !justify-center text-center uppercase tracking-wide transition-[transform,filter,background-color] duration-200 ease-out hover:brightness-110 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none sm:w-auto ${focusRing}`}
              >
                <Mail size={16} aria-hidden="true" /> Contact support team
              </a>
              <a
                href="#top"
                className={`btn-outline w-full !justify-center text-center transition-[transform,border-color,color] duration-200 ease-out hover:border-[#ce9143] hover:text-[#ce9143] active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none sm:w-auto ${focusRing}`}
              >
                <ArrowUp size={16} aria-hidden="true" /> Back to top
              </a>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
