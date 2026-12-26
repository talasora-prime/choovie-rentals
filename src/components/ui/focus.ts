const HEADING = "#main h1";
/** Counts the calls that name a place. The newest one is about the change on the screen; older ones stop looking. */
let newest = 0;

/**
 * For a change that takes the focused control away. The browser then leaves the focus on nothing, and the next Tab starts at
 * the top of the page. This gives it to the first of these places that is there; without one, to the page's heading.
 * A focus that is already somewhere else stays there. It looks for a few frames: React may draw the change after the next one.
 * It ends when the visitor goes on from the place it gave: a change after that is not its own.
 */
export function catchFocus(...places: string[]): void {
  const mine = places.length > 0 ? ++newest : newest;
  let frames = 20;
  let given: HTMLElement | undefined;
  const look = () => {
    if (mine !== newest) return;
    const now = document.activeElement;
    const lost = !now || now === document.body;
    if (given && !lost && now !== given) return;
    const element = [...places, HEADING].map((place) => document.querySelector<HTMLElement>(place)).find(Boolean);
    if (element && element !== now && (lost || now.matches(HEADING))) {
      if (element.tabIndex < 0) element.tabIndex = -1;
      element.focus();
    }
    if (element && element === document.activeElement) given = element;
    if (--frames > 0) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
