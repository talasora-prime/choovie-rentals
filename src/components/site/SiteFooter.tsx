import Link from "next/link";
import { hasTmdbTitles } from "./catalog-source";
import { Logo } from "./Logo";
import { footerNav, social } from "./nav";

export async function SiteFooter() {
  const tmdb = await hasTmdbTitles();
  return (
    <footer className="site-foot">
      <div className="ui-wrap">
        <div className="site-foot-top" id="site-links" tabIndex={-1}>
          <div className="site-foot-brand">
            <Logo />
            <p>4K UHD, Blu-ray and DVD rentals by mail from Milwaukee, Wisconsin.</p>
          </div>
          {footerNav.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2>{group.title}</h2>
              <ul>{group.items.map((item) => <li key={item.href}><Link href={item.href} prefetch={false}>{item.label}</Link></li>)}</ul>
            </nav>
          ))}
          <nav aria-label="Follow us">
            <h2>Follow us</h2>
            <ul>{social.map((item) => <li key={item.href}><a href={item.href} rel="noopener noreferrer">{item.label}</a></li>)}</ul>
          </nav>
        </div>
        <div className="site-foot-end">
          <p>© 2026 Choovie Rentals</p>
          {tmdb ? <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p> : null}
          <p className="site-preview">Preview: no real orders or payments</p>
        </div>
      </div>
    </footer>
  );
}
