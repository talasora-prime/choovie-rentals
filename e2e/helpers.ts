import { expect, test as base, type Page } from "@playwright/test";
import axe, { type AxeResults } from "axe-core";

/** Use this `test`: it also fails when a page throws, logs an error or breaks the content security policy. */
export const test = base.extend<{ allowErrors: RegExp[]; watchErrors: void }>({
  allowErrors: [[], { option: true }],
  watchErrors: [
    async ({ page, allowErrors }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(`thrown: ${error.message}`));
      page.on("console", (message) => { if (message.type() === "error") errors.push(`logged: ${message.text()}`); });
      await use();
      expect(errors.filter((text) => !allowErrors.some((allowed) => allowed.test(text))), "errors in the browser").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** WCAG 2.2 A and AA, plus axe's best practices for headings and landmarks. Pass a selector to check one part. */
export async function expectAccessible(page: Page, selector?: string): Promise<void> {
  // In a scrolled page a bar that stays on the screen can cover half of a button, and axe then calls the button too small.
  await page.evaluate(() => window.scrollTo(0, 0));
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
    const extra = document.documentElement.scrollWidth - width;
    const wide = [...document.querySelectorAll("body *")].filter((node) => node.getBoundingClientRect().right > width + 1).slice(0, 5);
    return { extra, wide: extra > 0 ? wide.map((node) => node.outerHTML.slice(0, 120)) : [] };
  });
  expect(report, `${page.url()} scrolls sideways`).toEqual({ extra: 0, wide: [] });
}
