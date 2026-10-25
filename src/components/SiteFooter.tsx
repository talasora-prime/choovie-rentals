import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { footerGroups, social, type NavItem } from "./nav";
import { Logo } from "./Logo";

function SocialIcon({ label }: { label: string }) {
  if (label === "Facebook") {
    return (
      <svg viewBox="0 0 24 24" className="size-6 md:size-8" fill="currentColor" aria-hidden="true">
        <path d="M14.5 8.5H17V5.5h-2.5C12 5.5 10 7.5 10 10v2H7.5V15H10v6.5h3V15h2.4l.6-3H13v-2c0-.8.7-1.5 1.5-1.5Z" />
      </svg>
    );
  }
  if (label === "Instagram") {
    return (
      <svg viewBox="0 0 24 24" className="size-6 md:size-8" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="size-5 md:size-[26px]" fill="currentColor" aria-hidden="true">
      <path d="M14.6 10.4 21.8 2h-2.1l-6.2 7.2L8.5 2H2.2l7.5 10.9L2.2 22h2.1l6.7-7.8L15.4 22h6.3l-7.1-11.6Zm-2.4 2.7-.8-1.1L5 3.6h2.6l5 7.1.8 1.1 6.4 9.1h-2.6l-5.4-7.8Z" />
    </svg>
  );
}

function FooterLink({ item }: { item: NavItem }) {
  return (
    <Link
      href={item.href}
      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="text-sm text-white/85 underline decoration-transparent decoration-2 underline-offset-4 hover:text-gold hover:decoration-gold"
    >
      {item.label}
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer-root mt-20 border-t border-white/10 bg-navy">
      <div className="footer-shell mx-auto w-full max-w-[1600px] px-6 py-10 lg:px-12 lg:py-12">
        <div className="flex flex-col gap-8 md:grid md:grid-cols-[188px_1fr] md:items-start md:gap-x-10">
          <div className="flex items-center justify-between gap-4 md:flex-col md:items-start md:justify-start md:gap-5">
            <Logo className="h-8 w-auto max-w-[150px] md:h-auto md:w-full md:max-w-none" />
            <ul className="flex shrink-0 items-center gap-4">
              {social.map((item) => (
                <li key={item.label}>
                  <a href={item.href} aria-label={item.label} target="_blank" rel="noopener noreferrer" className="text-white/85 hover:text-gold">
                    <SocialIcon label={item.label} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-3 gap-x-4 gap-y-6 md:gap-x-8">
            {footerGroups.map((group) => (
              <div key={group.title} className="min-w-0">
                <h2 className="text-sm font-bold text-white">{group.title}</h2>
                <ul className="mt-4 grid gap-3">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <FooterLink item={item} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="footer-meta mt-8 flex items-stretch justify-between gap-4 border-t border-white/15 pt-5 text-xs text-white/60">
          <div className="footer-lines flex min-w-0 flex-1 flex-col gap-2">
            <p className="min-w-0">© 2026 Choovie Rentals. All rights reserved.</p>
            <p>Developed by Talasora</p>
          </div>
          <div className="footer-top-slot">
            <a href="#top" aria-label="Back to top" className="footer-top grid place-items-center rounded-full border border-gold text-gold transition hover:bg-gold hover:text-black">
              <ArrowUp size={16} aria-hidden="true" className="back-to-top" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
