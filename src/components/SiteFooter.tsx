import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { footerGroups, social, type NavItem } from "./nav";
import { Logo } from "./Logo";

function SocialIcon({ label }: { label: string }) {
  if (label === "Facebook") {
    return (
      <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
        <path d="M14.5 8.5H17V5.5h-2.5C12 5.5 10 7.5 10 10v2H7.5V15H10v6.5h3V15h2.4l.6-3H13v-2c0-.8.7-1.5 1.5-1.5Z" />
      </svg>
    );
  }
  if (label === "Instagram") {
    return (
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
      <path d="M14.6 10.4 21.8 2h-2.1l-6.2 7.2L8.5 2H2.2l7.5 10.9L2.2 22h2.1l6.7-7.8L15.4 22h6.3l-7.1-11.6Zm-2.4 2.7-.8-1.1L5 3.6h2.6l5 7.1.8 1.1 6.4 9.1h-2.6l-5.4-7.8Z" />
    </svg>
  );
}

function FooterLink({ item, legal = false }: { item: NavItem; legal?: boolean }) {
  return (
    <Link
      href={item.href}
      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`choovie-link inline-flex min-h-11 items-center rounded-[4px] text-white/76 outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold lg:min-h-8 ${
        legal ? "font-sans text-xs leading-[18px]" : "font-display text-[13px] font-normal leading-5"
      }`}
    >
      {item.label}
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer border-t border-white/13 bg-navy">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-5 pb-4 pt-6 lg:gap-6 lg:px-20 lg:pb-6 lg:pt-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-8">
          <div className="flex items-center justify-between gap-3 lg:w-[190px] lg:shrink-0 lg:flex-col lg:items-start lg:justify-start lg:gap-4">
            <Logo className="h-auto w-[150px] max-w-full lg:w-[190px]" />
            <ul className="flex shrink-0 items-center">
              {social.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.href}
                    aria-label={item.label}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="choovie-press grid size-11 place-items-center rounded-[4px] text-white/76 outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    <SocialIcon label={item.label} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-x-6 lg:gap-x-8">
            {footerGroups.map((group) => (
              <div key={group.title} className="min-w-0">
                <h2 className="font-display text-xs font-semibold leading-5 text-white/76">{group.title}</h2>
                <ul className="mt-2 grid">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <FooterLink item={item} legal={group.title === "Legal"} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="h-px bg-white/13" />
        <div className="flex items-center gap-4 lg:gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-2 lg:contents">
            <p className="font-sans text-xs leading-[18px] text-white/66">© 2026 Choovie Rentals. All rights reserved.</p>
            <a
              href="https://darkdevstudio.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="choovie-link inline-flex min-h-11 items-center font-sans text-xs leading-[18px] text-white/76 outline-none! hover:text-gold focus-visible:ring-2 focus-visible:ring-gold lg:ml-auto lg:min-h-0"
            >
              Developed by DarkDev Studio
            </a>
          </div>
          <a
            href="#top"
            aria-label="Back to top"
            className="choovie-press grid size-11 shrink-0 place-items-center self-center rounded-full border border-gold text-gold outline-none! hover:bg-gold hover:text-[#020017] focus-visible:ring-2 focus-visible:ring-gold"
          >
            <ArrowUp size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
