// Runs before every request except the hashed files in /_next: old addresses, the content security policy and the robots header.
// Headers that never change are in next.config.ts. This one reads the environment, so one image works for preview and live.
import { NextResponse, type NextRequest } from "next/server";
import { lookUpProduct } from "@/lib/catalog/link-titles";
import { newAddress } from "@/lib/old-urls";

const STRIPE = "https://js.stripe.com https://*.js.stripe.com";

function pagePolicy(nonce: string, https: boolean): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // 'strict-dynamic': a script with the nonce may load more (Next's chunks, Stripe). Browsers then ignore the hosts after it.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${STRIPE}${dev ? " 'unsafe-eval'" : ""}`,
    // Inline styles are allowed: React's style={{...}} and Stripe need them, and a style cannot run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' https://api.stripe.com${dev ? " ws:" : ""}`,
    `frame-src ${STRIPE} https://hooks.stripe.com https://www.youtube-nocookie.com`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  let moved = newAddress(pathname, search);
  // Titles had other addresses in the old shop. Looked up here and not on the page, so an old link with a last slash needs one redirect.
  const product = /^\/product\/([^/?]+)(\?.*)?$/.exec(moved ?? `${pathname}${search}`);
  const found = product ? await lookUpProduct(product[1]!) : {};
  if (found.slug) moved = `/product/${found.slug}${product?.[2] ?? ""}`;
  const response = moved ? NextResponse.redirect(new URL(moved, request.nextUrl.origin), 308) : next(request, pathname, found.words);
  if (process.env.SITE_INDEXABLE !== "1") response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

function next(request: NextRequest, pathname: string, words = ""): NextResponse {
  if (/^\/(api|media)\//.test(pathname)) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    return response;
  }
  const nonce = btoa(crypto.randomUUID());
  const policy = pagePolicy(nonce, request.headers.get("x-forwarded-proto") === "https");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("x-page", pathname + request.nextUrl.search); // So a page can send a visitor to the login and back. Set here, never taken from the browser.
  headers.set("x-old-title", encodeURIComponent(words)); // For the search field of the not-found page.
  headers.set("Content-Security-Policy", policy); // Next reads the nonce from here and puts it on its own scripts.
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
