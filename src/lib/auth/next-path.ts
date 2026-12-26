const HERE = "https://here.invalid";

/** The one check for addresses to go back to (`next=`). Only pages of our own site pass, everything else gives the fallback. */
export function safeNextPath(value: unknown, fallback = "/my-account"): string {
  if (typeof value !== "string" || value.length > 500 || !value.startsWith("/")) return fallback;
  // Browsers read "\" as "/" and drop control characters, so "/\evil.com" and "/<tab>/evil.com" leave the site.
  if (/[\\\u0000-\u001f\u007f]/.test(value) || !URL.canParse(value, HERE)) return fallback;
  const url = new URL(value, HERE);
  const path = url.pathname + url.search + url.hash;
  if (url.origin !== HERE || path.startsWith("//") || /^\/api(\/|$)/i.test(url.pathname)) return fallback;
  return path;
}
