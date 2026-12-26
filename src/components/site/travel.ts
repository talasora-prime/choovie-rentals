// The page change, for public and member pages. The new content fades in while the header stands still, and the poster somebody clicked
// goes on to its place on the title page. Made by hand and not with the browser's view transitions: those take a picture of both pages
// first, and on a slow phone every click then waits 150 to 200 ms longer.

/** Set by Back and Forward: then nothing moves, and the whole page stands at once, so the browser finds the old scroll place. */
export const travel = { back: false };

type Poster = { src: string; from: DOMRect };
let carried: Poster | null = null;

/** A click on a title takes its poster along, when the poster is on the screen. */
export function leave(link: HTMLAnchorElement | null): void {
  const image = link?.pathname.startsWith("/product/") ? link.closest(".ui-card, .ui-disc-front, .cat-list > li")?.querySelector<HTMLImageElement>(".ui-poster img") : null;
  carried = image?.complete && image.naturalWidth ? { src: image.currentSrc, from: image.getBoundingClientRect() } : null;
}

// Listens from the moment this file is read: Next's own listener, which draws the page, comes later and must find `back` set.
if (typeof window !== "undefined") addEventListener("popstate", () => { travel.back = true; carried = null; });

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** "150ms", or ".15s" after the build has made the CSS smaller. */
const time = (name: string) => Number.parseFloat(token(name)) * (token(name).endsWith("ms") ? 1 : 1000);

/** Called when the new page is in the document and not yet painted. */
export function arrive(): void {
  const poster = carried ? document.querySelector<HTMLElement>(".title-case .ui-poster") : null;
  const picture = carried;
  carried = null;
  // The small file is on this device already, so it fills the case until the large one is here.
  if (poster && picture) poster.style.background = `center / cover url("${picture.src}")`;
  if (travel.back || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // In the account the tabs stand still, too.
  (document.querySelector(".acc-page") ?? document.getElementById("main"))?.animate({ opacity: [0, 1] }, { duration: time("--motion-fast"), easing: "ease-out" });
  // Next scrolls to the top right after this, still before the paint. Only then the place of the case is known.
  if (poster && picture) queueMicrotask(() => fly(poster, picture));
}

function fly(poster: HTMLElement, { src, from }: Poster): void {
  const to = poster.getBoundingClientRect();
  if (!to.width || !from.width) return;
  const image = Object.assign(new Image(), { src, alt: "", className: "site-travel" });
  Object.assign(image.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  document.body.append(image);
  poster.style.visibility = "hidden";
  const start = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`;
  const land = () => { poster.style.visibility = ""; image.remove(); };
  image.animate({ transform: [start, "none"] }, { duration: time("--motion-base"), easing: token("--ease-out") }).finished.then(land, land);
}
