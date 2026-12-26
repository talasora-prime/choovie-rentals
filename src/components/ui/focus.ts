const HEADING = "#main h1";

/**
 * For a change that takes the focused control away. The browser then leaves the focus on nothing, and the next Tab starts at
 * the top of the page. This gives it to the first of these places that is there; without one, to the page's heading.
 * A focus that is already somewhere else stays there. On a slow computer the control is still there in the next frame and
 * goes a little later, so this looks for a few frames.
 */
export function catchFocus(...places: string[]): void {
  let looks = 12;
  const look = () => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.matches(HEADING)) {
      if (--looks > 0) requestAnimationFrame(look);
      return;
    }
    for (const place of [...places, HEADING]) {
      const element = document.querySelector<HTMLElement>(place);
      if (!element) continue;
      if (element.tabIndex < 0) element.tabIndex = -1;
      return element.focus();
    }
  };
  requestAnimationFrame(look);
}
