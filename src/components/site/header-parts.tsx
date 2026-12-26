"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, Suspense, useEffect, useState, type MouseEvent } from "react";
import { useQueue } from "@/components/queue/QueueProvider";
import { MenuIcon, QueueIcon, SearchIcon } from "./icons";
import { isCurrent, mainNav, QUEUE, SEARCH, STAFF } from "./nav";

// Both load when someone reaches for them, not with the page.
const loadSearch = () => import("@/components/search/SearchOverlay");
const loadMenu = () => import("./MenuSheet");
const SearchOverlay = lazy(loadSearch);
const MenuSheet = lazy(loadMenu);

export function MainNav({ staff }: { staff: boolean }) {
  const pathname = usePathname();
  return (
    <ul>
      {(staff ? [...mainNav, STAFF] : mainNav).map((item) => (
        <li key={item.href}>
          <Link href={item.href} prefetch={false} aria-current={isCurrent(pathname, item.href) ? "page" : undefined}>{item.label}</Link>
        </li>
      ))}
    </ul>
  );
}

const plainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** Opens the search panel. Without script it is a link to the search page. */
export function SearchButton() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <a
        href={SEARCH}
        data-stay
        className="site-tool site-search"
        aria-label="Search"
        aria-haspopup="dialog"
        onPointerEnter={loadSearch}
        onFocus={loadSearch}
        onClick={(event) => {
          if (!plainClick(event)) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        <SearchIcon /><span>Search</span>
      </a>
      {open ? <Suspense><SearchOverlay onClose={() => setOpen(false)} /></Suspense> : null}
    </>
  );
}

/** The number everyone sees, with the word for a screen reader. */
export const DiscCount = ({ count }: { count: number }) => (
  <> <b className="site-count">{count}</b> <i className="sr-only">{count === 1 ? "disc" : "discs"}</i></>
);

/** `known` is the count from the server, until the browser has its own. */
export function QueueLink({ known }: { known: number }) {
  const queue = useQueue();
  const count = queue.ready ? queue.count : known;
  return (
    <Link href={QUEUE} prefetch={false} className="site-tool site-queue">
      <QueueIcon /><span>Movie Queue</span>{count ? <DiscCount count={count} /> : null}
    </Link>
  );
}

/** Phone only. Without script it jumps to the same links in the footer. */
export function MenuButton({ signedIn, staff }: { signedIn: boolean; staff: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <a
        href="#site-links"
        data-stay
        className="site-tool site-menu"
        aria-haspopup="dialog"
        aria-label="Menu"
        onPointerDown={loadMenu}
        onFocus={loadMenu}
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        <MenuIcon />
      </a>
      {open ? <Suspense><MenuSheet signedIn={signedIn} staff={staff} pathname={pathname} onClose={() => setOpen(false)} /></Suspense> : null}
    </>
  );
}
