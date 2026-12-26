import Link from "next/link";
import { CartIcon, UserIcon } from "./icons";
import { Logo } from "./Logo";
import type { HeaderState } from "./header-state";
import { DiscCount, MainNav, MenuButton, QueueLink, SearchButton } from "./header-parts";
import "./site.css";

export function SiteHeader({ state }: { state: HeaderState }) {
  return (
    <header className="site-head" data-staff={state.staff || undefined}>
      <div className="ui-wrap site-bar">
        <Link href="/" prefetch={false} aria-label="Choovie home" className="site-logo"><Logo /></Link>
        <nav aria-label="Main" className="site-nav"><MainNav staff={state.staff} /></nav>
        <div className="site-tools">
          <SearchButton />
          <QueueLink known={state.queue} />
          <Link href="/cart" prefetch={false} className="site-tool">
            <CartIcon /><span>Cart</span>{state.cart > 0 ? <DiscCount count={state.cart} /> : null}
          </Link>
          <Link href="/my-account" prefetch={false} className="site-tool site-account">
            <UserIcon /><span>{state.signedIn ? state.name : "Log in"}</span>
          </Link>
          <MenuButton signedIn={state.signedIn} staff={state.staff} />
        </div>
      </div>
    </header>
  );
}
