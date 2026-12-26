import type { ReactNode } from "react";
import Link from "next/link";
import "./problem.css";

const LINKS = [
  { href: "/product-type/movies", label: "Movies" },
  { href: "/product-type/tv-shows", label: "Shows" },
  { href: "/product-type/coming-soon", label: "Coming soon" },
  { href: "/faq", label: "FAQ" },
];

/** A shelf with one disc missing. Only a drawing: the spines carry no names. */
function GapShelf() {
  return (
    <div className="problem-shelf" aria-hidden="true">
      {["#7a2230", "#1f4f7a", "#5a4a1c", "#23563f", "", "#4b2f6b", "#7a4a1e", "#2b3f66", "#6b2f55", "#2f5d5a", "#5b2a2a"].map((color, index) =>
        color ? <i key={index} style={{ backgroundColor: color }} /> : <b key={index} />,
      )}
    </div>
  );
}

/** Not found and error pages. The search is a plain form, so it works when scripts don't. `words` fill it in. */
export function ProblemPage({ title, children, action, words }: { title: string; children: ReactNode; action?: ReactNode; words?: string }) {
  return (
    <div className="ui-wrap problem">
      <GapShelf />
      <h1 className="ui-h1">{title}</h1>
      <div className="problem-text">{children}</div>
      {action}
      <form className="problem-search" action="/product-type/movies" role="search" aria-label="Movies and shows">
        <div className="ui-field">
          <label htmlFor="problem-search">Search movies and shows</label>
          <span className="ui-control"><input id="problem-search" type="search" name="s" autoComplete="off" enterKeyHint="search" defaultValue={words} required /></span>
        </div>
        <button className="ui-btn ui-btn-secondary ui-btn-md">Search</button>
      </form>
      <nav aria-label="Other places to go">
        <ul className="problem-links">{LINKS.map((link) => <li key={link.href}><Link href={link.href}>{link.label}</Link></li>)}</ul>
      </nav>
    </div>
  );
}
