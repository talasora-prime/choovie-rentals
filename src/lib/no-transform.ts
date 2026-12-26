// Cloudflare rewrites HTML on its way to the visitor: it hides email addresses and adds scripts of its own (/cdn-cgi/...). React then
// finds another page than the one it rendered, and our content security policy blocks the script. `Cache-Control: no-transform` stops that:
// https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/
// It also stops compression, at Cloudflare and in Next, which looks for the word before it compresses. So the word is added here, when the
// headers leave and Next has already compressed. Cloudflare passes our gzip on as it is.
// The same place decides which pages the browser may keep for Back and Forward (withoutNoStore).
import { ServerResponse } from "node:http";

const done = Symbol.for("choovie.no-transform");

/** `private, no-store` stays what it is, with one word more. Null when there is nothing to change. */
export function withNoTransform(contentType: unknown, cacheControl: unknown): string | null {
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(String(contentType ?? ""))) return null;
  const now = String(cacheControl ?? "");
  if (/\bno-transform\b/i.test(now)) return null;
  return now ? `${now}, no-transform` : "no-transform";
}

const PUBLIC_PAGE = /^\/(?:$|\?|(?:product|product-type|search|subscribe|20off|faq|privacy-policy|terms-and-conditions)\/?(?:[?]|$)|product(?:-type)?\/)/;

/**
 * Next marks every page `no-store`, and then the browser may not keep it for Back and Forward. A public page that was sent to somebody
 * without a login holds nothing personal, so there the word goes. `private, no-cache` stays: no shared cache, and a new visit asks again.
 */
export function withoutNoStore(page: { url?: string; cookie?: string; status: number }, cacheControl: string): string {
  const keep = page.status === 200 && PUBLIC_PAGE.test(page.url ?? "") && !page.cookie?.includes("authjs.session-token");
  return keep ? cacheControl.replace(/\bno-store\b,?\s*/i, "").replace(/,\s*$/, "") : cacheControl;
}

/** For every HTML answer of this process: pages, errors and redirects, whoever made them. */
export function sendHtmlUntouched(): void {
  const response = ServerResponse.prototype as ServerResponse & { [done]?: true };
  if (response[done]) return;
  response[done] = true;
  const writeHead = response.writeHead as (...args: unknown[]) => ServerResponse;
  response.writeHead = function (this: ServerResponse, ...args: unknown[]) {
    if (!this.headersSent) {
      const value = withNoTransform(this.getHeader("content-type"), this.getHeader("cache-control"));
      const status = typeof args[0] === "number" ? args[0] : this.statusCode;
      if (value) this.setHeader("Cache-Control", withoutNoStore({ url: this.req.url, cookie: this.req.headers.cookie, status }, value));
    }
    return writeHead.apply(this, args);
  } as ServerResponse["writeHead"];
}
