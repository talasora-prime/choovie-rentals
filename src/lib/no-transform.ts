// Cloudflare rewrites HTML on its way to the visitor: it hides email addresses and adds scripts of its own (/cdn-cgi/...). React then
// finds another page than the one it rendered, and our content security policy blocks the script. `Cache-Control: no-transform` stops that:
// https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/
// It also stops compression, at Cloudflare and in Next, which looks for the word before it compresses. So the word is added here, when the
// headers leave and Next has already compressed. Cloudflare passes our gzip on as it is.
import { ServerResponse } from "node:http";

const done = Symbol.for("choovie.no-transform");

/** `private, no-store` stays what it is, with one word more. Null when there is nothing to change. */
export function withNoTransform(contentType: unknown, cacheControl: unknown): string | null {
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(String(contentType ?? ""))) return null;
  const now = String(cacheControl ?? "");
  if (/\bno-transform\b/i.test(now)) return null;
  return now ? `${now}, no-transform` : "no-transform";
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
      if (value) this.setHeader("Cache-Control", value);
    }
    return writeHead.apply(this, args);
  } as ServerResponse["writeHead"];
}
