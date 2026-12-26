import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import axe, { type AxeResults } from "axe-core";

export function collectErrors(context: BrowserContext, errors: string[]): void {
  const add = (text: string) => {
    // Chrome drops running requests when any network of this machine changes, such as a Docker container that starts. Not the site's fault.
    if (!text.includes("ERR_NETWORK_CHANGED")) errors.push(text);
  };
  context.on("weberror", (error) => add(`thrown: ${error.error().message}`));
  context.on("console", (message) => { if (message.type() === "error") add(`logged: ${message.text()}`); });
}

/** Use this `test`: it also fails when a page throws, logs an error or breaks the content security policy. */
export const test = base.extend<{ allowErrors: RegExp[]; watchErrors: void }>({
  allowErrors: [[], { option: true }],
  watchErrors: [
    async ({ context, allowErrors }, use) => {
      const errors: string[] = [];
      collectErrors(context, errors);
      await use();
      expect(errors.filter((text) => !allowErrors.some((allowed) => allowed.test(text))), "errors in the browser").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Both checks on the page as it is now. Reports what it finds and lets the test go on. */
export async function look(page: Page): Promise<void> {
  const where = new URL(page.url()).pathname;
  for (const check of [() => expectAccessible(page), () => expectNoSidewaysScroll(page)]) {
    const found = await check().then(() => null, (error: Error) => error.message);
    expect.soft(found, `the page ${where}`).toBeNull();
  }
}

/** WCAG 2.2 A and AA, plus axe's best practices for headings and landmarks. Pass a selector to check one part. */
export async function expectAccessible(page: Page, selector?: string): Promise<void> {
  // In a scrolled page a bar that stays on the screen can cover half of a button, and axe then calls the button too small.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page).toHaveTitle(/./); // The title of the next page comes a moment after its content.
  await page.evaluate(axe.source);
  const results = await page.evaluate(async (part) => {
    const axe = (window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<AxeResults> } }).axe;
    return axe.run(part ?? document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"], resultTypes: ["violations"] });
  }, selector);
  const found = results.violations.map((rule) => `${rule.id}: ${rule.help}\n    ${rule.nodes.slice(0, 5).map((node) => node.target.join(" ")).join("\n    ")}`);
  expect(found, `accessibility of ${page.url()}`).toEqual([]);
}

/** Nothing may be wider than the window. Names the widest elements when it is. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const report = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    // Less than nothing is the room kept for a scrollbar that headless browsers don't draw.
    const extra = Math.max(0, document.documentElement.scrollWidth - width);
    const wide = [...document.querySelectorAll("body *")].filter((node) => node.getBoundingClientRect().right > width + 1).slice(0, 5);
    return { extra, wide: extra > 0 ? wide.map((node) => node.outerHTML.slice(0, 120)) : [] };
  });
  expect(report, `${page.url()} scrolls sideways`).toEqual({ extra: 0, wide: [] });
}

/**
 * One scrollbar at a time. An open dialog fits in the window and only its content scrolls, a video in it is seen as a whole, and nothing
 * scrolls by a few pixels: that is a border or a margin nobody counted. Headless browsers draw no scrollbars, so no picture shows this.
 */
export async function expectOneScrollbar(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const report = await page.evaluate(() => {
    const name = (node: Element) => `${node.tagName.toLowerCase()}.${String(node.getAttribute("class") ?? "").split(" ").join(".")}`;
    const found: string[] = [];
    for (const dialog of document.querySelectorAll("dialog[open]")) {
      const box = dialog.getBoundingClientRect();
      if (dialog.scrollHeight > dialog.clientHeight) found.push(`${name(dialog)} scrolls as a whole, by ${dialog.scrollHeight - dialog.clientHeight} px`);
      if (box.top < -1 || box.left < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1) found.push(`${name(dialog)} is larger than the window`);
      for (const video of dialog.querySelectorAll("iframe")) {
        const frame = video.getBoundingClientRect();
        if (frame.top < box.top || frame.bottom > box.bottom + 1) found.push("the video is cut off");
      }
    }
    for (const node of document.querySelectorAll("body, body *")) {
      const { overflowY, overflowX } = getComputedStyle(node);
      const [down, across] = [node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth];
      if (/auto|scroll/.test(overflowY) && down > 0 && down < 8) found.push(`${name(node)} scrolls down by ${down} px`);
      if (/auto|scroll/.test(overflowX) && across > 0 && across < 8) found.push(`${name(node)} scrolls sideways by ${across} px`);
    }
    return found;
  });
  expect(report, `${page.url()} at ${size.width}x${size.height}`).toEqual([]);
}

/** Every link and button in the header is whole: inside the window, no word cut or shortened, and none touches the next one. */
export async function expectHeaderWhole(page: Page): Promise<void> {
  const found = await page.getByRole("banner").evaluate((header) => {
    const wrong: string[] = [];
    const items = [...header.querySelectorAll<HTMLElement>("a, button")].filter((item) => item.getBoundingClientRect().width > 0);
    const contents = items.map((item) => {
      // Words hidden for the eye are 1 px wide.
      const right = Math.max(0, ...[...item.querySelectorAll("*")].map((part) => part.getBoundingClientRect()).filter((part) => part.width > 1).map((part) => part.right));
      return { item, name: item.textContent!.trim() || "the logo", box: item.getBoundingClientRect(), right };
    });
    contents.forEach(({ item, name, box, right }, at) => {
      if (right > box.right + 1) wrong.push(`${name} is wider than its place`);
      if (box.left < -1 || box.right > document.documentElement.clientWidth + 11) wrong.push(`${name} is outside the window`);
      for (const word of item.querySelectorAll<HTMLElement>("span")) if (word.clientWidth > 1 && word.scrollWidth > word.clientWidth + 1) wrong.push(`"${word.textContent}" is cut`);
      const next = contents[at + 1];
      if (next && next.box.left < box.right - 1) wrong.push(`${name} touches ${next.name} by ${Math.round(box.right - next.box.left)} px`);
    });
    return wrong;
  });
  expect(found, `the header at ${page.viewportSize()!.width} px`).toEqual([]);
}
