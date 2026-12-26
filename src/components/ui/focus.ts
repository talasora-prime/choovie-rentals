const HEADING = "#main h1";

/**
 * For a change that takes the focused control away. The browser then leaves the focus on nothing, and the next Tab starts at
 * the top of the page. This gives it to the first of these places that is there; without one, to the page's heading.
 * A focus that is already somewhere else stays there. It looks for a few frames: React may draw the change after the next one.
 */
export function catchFocus(...places: string[]): void {
  let frames = 20;
  const look = () => {
    const now = document.activeElement;
    if (!now || now === document.body || now.matches(HEADING)) {
      const element = [...places, HEADING].map((place) => document.querySelector<HTMLElement>(place)).find(Boolean);
      if (element && element !== now) {
        if (element.tabIndex < 0) element.tabIndex = -1;
        element.focus();
      }
    }
    if (--frames > 0) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
