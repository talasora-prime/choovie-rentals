export type NavItem = { href: string; label: string };

export const MOVIES = "/product-type/movies";
export const SHOWS = "/product-type/tv-shows";
export const COMING_SOON = "/product-type/coming-soon";
export const SEARCH = "/search";
export const QUEUE = "/movie-que";

/** Only shown to people who work here. */
export const STAFF: NavItem = { href: "/staff", label: "Staff area" };

export const mainNav: NavItem[] = [
  { href: MOVIES, label: "Movies" },
  { href: SHOWS, label: "Shows" },
  { href: COMING_SOON, label: "Coming soon" },
  { href: "/subscribe", label: "Plans" },
  { href: "/faq", label: "FAQ" },
];

export const footerNav: { title: string; items: NavItem[] }[] = [
  { title: "Browse", items: mainNav.slice(0, 3) },
  { title: "Membership", items: [...mainNav.slice(3), { href: "/faq#contact", label: "Contact us" }, { href: QUEUE, label: "Movie Queue" }, { href: "/cart", label: "Cart" }, { href: "/my-account", label: "My Account" }] },
  { title: "Legal", items: [{ href: "/privacy-policy", label: "Privacy policy" }, { href: "/terms-and-conditions", label: "Terms and conditions" }] },
];

export const social: NavItem[] = [
  { href: "https://www.facebook.com/choovierentals/", label: "Facebook" },
  { href: "https://www.instagram.com/choovie_rentals/", label: "Instagram" },
  { href: "https://x.com/ChoovieRentals", label: "X" },
];

export const isCurrent = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
export const searchHref = (q: string) => (q.trim() ? `${SEARCH}?s=${encodeURIComponent(q.trim())}` : SEARCH);
