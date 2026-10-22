export type NavItem = { href: string; label: string; external?: boolean };

/** Header and mobile menu order, as in the Figma navbar. */
export const nav: NavItem[] = [
  { href: "/", label: "Homepage" },
  { href: "/faq", label: "FAQ" },
  { href: "/movie-que", label: "Movie Queue" },
  { href: "/subscribe", label: "Subscribe" },
  // The in-app coming-soon page exists, so this stays an internal link.
  { href: "/product-type/coming-soon", label: "Coming Soon" },
  { href: "/product-type/movies", label: "Movies" },
  { href: "/product-type/tv-shows", label: "Shows" },
];

const byLabel = (labels: string[]) => labels.map((l) => nav.find((n) => n.label === l)!);

export const footerGroups = [
  { title: "Browse", items: byLabel(["Movies", "Shows", "Coming Soon"]) },
  { title: "Choovie", items: byLabel(["Homepage", "Movie Queue", "Subscribe", "FAQ"]) },
  {
    title: "Legal",
    items: [
      { href: "/privacy-policy", label: "Privacy Policy" },
      { href: "/terms-and-conditions", label: "Terms and Conditions" },
    ] as NavItem[],
  },
];

export const social = [
  { label: "Facebook", href: "https://www.facebook.com/choovierentals/", icon: "/icons/facebook.svg" },
  { label: "Instagram", href: "https://www.instagram.com/choovie_rentals/", icon: "/icons/instagram.svg" },
  { label: "X", href: "https://x.com/ChoovieRentals", icon: "/icons/x.svg" },
];

export function isActive(pathname: string, item: NavItem) {
  if (item.external) return false;
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Where "Show more" and Enter-with-no-selection go. Same parameter the old header form used. */
export const resultsHref = (q: string) => `/product-type/movies?s=${encodeURIComponent(q.trim())}`;
