// Links and bookmarks from the WordPress site keep working. Each needs at most one redirect.

const MOVED: Record<string, string> = {
  "/shop": "/product-type/movies",
  "/product-type/regular": "/product-type/movies",
  "/home": "/",
  "/movie-queue": "/movie-que",
  "/my-account/edit-account": "/my-account/account-details",
  "/my-account/edit-address": "/my-account/addresses",
  "/my-account/edit-address/billing": "/my-account/addresses/billing",
  "/my-account/edit-address/shipping": "/my-account/addresses/shipping",
  "/my-account/add-payment-method": "/my-account/payment-methods/add",
  "/my-account/customer-logout": "/my-account/log-out",
};
const MOVIES = "/product-type/movies";
const WOO_PARAMS = ["add-to-cart", "quantity", "variation_id", "product_id", "added-to-cart"];

/** The address a request should move to, as a path with its query, or null when it is already right. */
export function newAddress(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search);
  let path = pathname.replace(/(?!^)\/+$/, "");
  path = MOVED[path] ?? path;
  if (/^\/20off$/i.test(path)) path = "/20off"; // The code is printed as 20OFF, so people type it that way.
  if (/^\/product-category\/./.test(path)) path = MOVIES;
  if (/^\/my-account\/view-order\/./.test(path)) path = "/my-account/orders";
  if (/^\/my-account\/view-subscription\/./.test(path)) path = "/my-account/subscriptions";

  let changedQuery = false;
  const page = /^(\/product-type\/[a-z-]+|\/shop)\/page\/(\d{1,4})$/.exec(path);
  if (page) {
    path = MOVED[page[1]!] ?? page[1]!;
    params.set("page", page[2]!);
    changedQuery = true;
  }
  // The old numbers mean nothing here: show the title that was linked, else the films. Links to checkout were plans.
  if (params.has("add-to-cart")) {
    for (const name of [...params.keys()]) if (WOO_PARAMS.includes(name) || name.startsWith("attribute_")) params.delete(name);
    if (path === "/") path = MOVIES;
    if (path === "/checkout") path = "/subscribe";
    changedQuery = true;
  }
  if (path === "/" && params.has("s")) {
    path = MOVIES;
    params.delete("post_type");
    changedQuery = true;
  }
  if (path === pathname && !changedQuery) return null;
  const query = changedQuery ? params.toString() : search.replace(/^\?/, "");
  return query ? `${path}?${query}` : path;
}
