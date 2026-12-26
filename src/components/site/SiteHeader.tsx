import Link from "next/link";
import { CartIcon, UserIcon } from "./icons";
import { Logo } from "./Logo";
import type { HeaderState } from "./header-state";
import { MainNav, MenuButton, QueueLink, SearchButton } from "./header-parts";
import "./site.css";

export function SiteHeader({ state }: { state: HeaderState }) {
  return (
    <header className="site-head">
      <div className="ui-wrap site-bar">
        <Link href="/" prefetch={false} aria-label="Choovie home" className="site-logo"><Logo /></Link>
        <nav aria-label="Main" className="site-nav"><MainNav /></nav>
        <div className="site-tools">
          <SearchButton />
          <QueueLink count={state.queue} />
          {state.cart > 0 ? (
            <Link href="/cart" prefetch={false} className="site-tool" aria-label={`Cart, ${state.cart} ${state.cart === 1 ? "disc" : "discs"}`}>
              <CartIcon /><b className="site-count">{state.cart}</b>
            </Link>
          ) : null}
          <Link href="/my-account" prefetch={false} className="site-tool site-account">
            <UserIcon /><span>{state.signedIn ? state.name : "Log in"}</span>
          </Link>
          <MenuButton signedIn={state.signedIn} />
        </div>
      </div>
    </header>
  );
}
