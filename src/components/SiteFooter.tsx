import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { nav } from "./nav";

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="shell grid gap-8 py-10 md:grid-cols-3">
        <div className="min-w-0">
          <img src="/choovie-logo.svg" alt="Choovie Rentals" width={708} height={136} className="h-8 w-auto max-w-full" />
          <p className="mt-2 text-sm text-muted">4K Blu-ray and DVD rentals by mail. Shipping included both ways.</p>
        </div>
        <ul className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {nav.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="break-words text-muted hover:text-gold">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="grid content-start gap-2 text-sm">
          <Link href="/privacy-policy" className="text-muted hover:text-gold">
            Privacy Policy
          </Link>
          <Link href="/terms-and-conditions" className="text-muted hover:text-gold">
            Terms and Conditions
          </Link>
          <a href="#top" className="mt-4 inline-flex items-center gap-2 text-muted hover:text-gold">
            <ArrowUp size={16} aria-hidden="true" /> Back to top
          </a>
        </div>
      </div>
    </footer>
  );
}
