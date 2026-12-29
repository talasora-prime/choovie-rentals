"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
import { logoutAction } from "@/app/my-account/actions";
import { Dialog } from "@/components/ui/Dialog";
import type { OpenWork } from "@/lib/staff/work";
import { FindField } from "./FindField";
import { KeyIcon, LogOutIcon, MenuIcon, SearchIcon, ShopIcon, SidebarIcon } from "./icons";
import { DAILY, GROUPS, isOpen, SIDE_COOKIE, type Side, type StaffPage } from "./nav";

type Person = { name: string; role: string };
type Tip = { text: string; left: number; top: number };

/** In this range the menu is folded until somebody opens it. The same numbers are in staff.css. */
const NARROW = "(max-width: 1200px)";
const onNarrow = (changed: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Everything around a staff page: the side menu on a wide screen, the bar and the menu sheet on a small one. */
export function StaffShell({ staff, side: remembered, work: first, children }: { staff: Person; side: Side; work: OpenWork; children: ReactNode }) {
  const path = usePathname() ?? "";
  const [side, setSide] = useState(remembered);
  const [sheet, setSheet] = useState<"menu" | "find" | null>(null);
  const narrow = useSyncExternalStore(onNarrow, () => matchMedia(NARROW).matches, () => false);
  const folded = side === "folded" || (side === "auto" && narrow);
  const work = useOpenWork(first, path);
  const { tip, tipEvents, holdTip, hideTip } = useTip();

  useEffect(() => setSheet(null), [path]);
  // A dialog gives the focus to its first button. Here it belongs in the field, so a scan lands there.
  useEffect(() => {
    if (sheet === "find") document.getElementById("staff-find-large")?.focus();
  }, [sheet]);

  const toggle = () => {
    const next: Side = folded ? "open" : "folded";
    setSide(next);
    hideTip();
    document.cookie = `${SIDE_COOKIE}=${next}; path=/staff; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  };
  const latest = useRef(toggle);
  latest.current = toggle;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key?.toLowerCase() !== "b" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.repeat) return;
      // Some barcode scanners send Ctrl+B before each code.
      if (event.target instanceof Element && event.target.closest(".st-scan")) return;
      if (matchMedia("(max-width: 900px)").matches || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      latest.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const find = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setSheet("find");
  };
  const findLink = (className: string) => (
    <a href="/staff/find" data-stay className={className} aria-haspopup="dialog" onClick={find} data-tip="Find a box"><SearchIcon size={22} /><span className="sr-only">Find a box</span></a>
  );

  return (
    <div className="st-app" data-side={side}>
      <a href="#staff-page" className="site-skip">Skip to content</a>

      <div className="st-side" {...tipEvents}>
        {/* The logo is whole or not there. The folded menu starts with the search. */}
        <Link href="/staff" className="st-brand"><img className="st-logo" src="/choovie-logo.svg" alt="Choovie staff" width={708} height={136} /></Link>
        <FindField id="staff-find" />
        {findLink("st-item st-find-button")}
        <nav aria-label="Staff" id="staff-menu" className="st-nav"><Groups path={path} work={work} admin={staff.role === "admin"} id="side" /></nav>
        <div className="st-foot">
          <Me staff={staff} path={path} />
          <button type="button" className="st-item" aria-expanded={!folded} aria-controls="staff-menu" aria-keyshortcuts="Control+B Meta+B" onClick={toggle} data-tip="Open the menu (Ctrl+B)">
            <SidebarIcon /><span className="st-label">{folded ? "Open the menu" : "Fold the menu"}</span>
          </button>
        </div>
      </div>
      {tip ? <div className="st-tip" style={{ left: tip.left, top: tip.top }} aria-hidden="true" {...holdTip}><span>{tip.text}</span></div> : null}

      <div className="st-top">
        <Link href="/staff" className="st-brand"><img className="st-logo" src="/choovie-logo.svg" alt="Choovie staff" width={708} height={136} /></Link>
        <nav aria-label="Daily work" className="st-bar">
          <ul>{DAILY.map((page) => <li key={page.href}><Item page={page} path={path} work={work} /></li>)}</ul>
        </nav>
        {findLink("st-tool")}
        <button type="button" className="st-tool" aria-haspopup="dialog" onClick={() => setSheet("menu")}><MenuIcon size={24} /><span className="sr-only">Menu</span></button>
      </div>

      <div id="staff-page" tabIndex={-1} className="st-main">{children}</div>

      <Dialog open={sheet === "menu"} onClose={() => setSheet(null)} title="Menu" look="sheet">
        {/* The page that is open leads nowhere new, so a tap on it only closes the menu. */}
        <nav aria-label="All staff pages" className="st-sheet" onClick={(event) => { if ((event.target as Element).closest("a")) setSheet(null); }}>
          <Groups path={path} work={work} admin={staff.role === "admin"} id="sheet" />
          <div className="st-foot"><Me staff={staff} path={path} /></div>
        </nav>
      </Dialog>
      <Dialog open={sheet === "find"} onClose={() => setSheet(null)} title="Find a box"><FindField id="staff-find-large" large /></Dialog>
    </div>
  );
}

function Groups({ path, work, admin, id }: { path: string; work: OpenWork; admin: boolean; id: string }) {
  return GROUPS.map(({ name, pages }, index) => (
    <div key={name} className="st-group">
      <p id={`${id}-${index}`}><span className="st-label">{name}</span></p>
      <ul aria-labelledby={`${id}-${index}`}>{pages.filter((page) => admin || !page.admin).map((page) => <li key={page.href}><Item page={page} path={path} work={work} /></li>)}</ul>
    </div>
  ));
}

function Item({ page, path, work }: { page: StaffPage; path: string; work: OpenWork }) {
  const { href, label, icon: Icon } = page;
  const open = page.work ? work[page.work] : 0;
  return (
    <Link href={href} prefetch={false} className="st-item" aria-current={isOpen(page, path) ? "page" : undefined} data-tip={open ? `${label}, ${open} open` : label}>
      <Icon />
      <span className="st-label">{label}</span>
      {open ? <span className="st-count">{open > 99 ? "99+" : open}<span className="sr-only"> open</span></span> : null}
    </Link>
  );
}

function Me({ staff, path }: { staff: Person; path: string }) {
  return (
    <>
      <p className="st-me"><span className="sr-only">Logged in as </span><strong>{staff.name}</strong> <span>{staff.role}</span></p>
      <Link href="/staff/my-login" prefetch={false} className="st-item" aria-current={path.startsWith("/staff/my-login") ? "page" : undefined} data-tip="My login"><KeyIcon /><span className="st-label">My login</span></Link>
      <Link href="/" prefetch={false} className="st-item" data-tip="Go to the shop"><ShopIcon /><span className="st-label">Go to the shop</span></Link>
      <form action={logoutAction}>
        <button type="submit" className="st-item" data-tip={`Log out ${staff.name}`}><LogOutIcon /><span className="st-label">Log out</span></button>
      </form>
    </>
  );
}

/**
 * The counts beside the menu. The layout sends them with the first page and after every action. It does not run again when somebody
 * only opens another page, so those are asked for here: on the next page, and when this tab is looked at again.
 */
function useOpenWork(first: OpenWork, path: string): OpenWork {
  const [later, setLater] = useState<{ after: OpenWork; work: OpenWork } | null>(null);
  const fresh = useRef<OpenWork | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    const ask = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const answer = await fetch("/api/staff/work", { signal: stop.signal });
        if (answer.ok) setLater({ after: first, work: (await answer.json()) as OpenWork });
      } catch {
        // The old numbers stay. The next page asks again.
      }
    };
    if (fresh.current === first) void ask();
    fresh.current = first;
    document.addEventListener("visibilitychange", ask);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", ask);
    };
  }, [first, path]);
  return later?.after === first ? later.work : first;
}

/** The name of an icon beside the folded menu, on hover and on focus. Escape hides it, and the pointer may rest on it. */
function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const hideTip = () => setTip(null);
  const show = (event: SyntheticEvent) => {
    const menu = event.currentTarget as HTMLElement;
    const item = (event.target as Element).closest<HTMLElement>("[data-tip]");
    if (menu.offsetWidth > 100 || !item || (event.type === "focus" && !item.matches(":focus-visible"))) return hideTip();
    const box = item.getBoundingClientRect();
    setTip({ text: item.dataset.tip!, left: menu.getBoundingClientRect().right - 6, top: box.top + box.height / 2 });
  };
  const leave = (event: MouseEvent) => {
    const to = event.relatedTarget;
    if (!(to instanceof Element && to.closest(".st-tip, .st-side"))) hideTip();
  };
  useEffect(() => {
    if (!tip) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setTip(null);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [tip]);
  return { tip, hideTip, tipEvents: { onMouseOver: show, onMouseLeave: leave, onFocus: show, onBlur: hideTip, onClick: hideTip }, holdTip: { onMouseLeave: leave } };
}
