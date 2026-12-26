const HEADING = "#main h1";

/**
 * For a change that takes the focused control away. The browser then leaves the focus on nothing, and the next Tab starts at
 * the top of the page. This gives it to the first of these places that is there; without one, to the page's heading.
 * A focus that is already somewhere else stays there.
 */
export function catchFocus(...places: string[]): void {
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.matches(HEADING)) return;
    for (const place of [...places, HEADING]) {
      const element = document.querySelector<HTMLElement>(place);
      if (!element) continue;
      if (element.tabIndex < 0) element.tabIndex = -1;
      return element.focus();
    }
  });
}
