import assert from "node:assert/strict";
import { test } from "node:test";
import { newAddress } from "../../src/lib/old-urls";

const move = (url: string) => { const [path, query] = url.split("?"); return newAddress(path!, query ? `?${query}` : ""); };

test("every old address needs at most one redirect, with and without the last slash", () => {
  const kept = ["/", "/faq", "/movie-que", "/subscribe", "/20off", "/product-type/movies", "/product-type/tv-shows", "/product-type/coming-soon",
    "/product/dune-part-two", "/cart", "/checkout", "/my-account", "/privacy-policy", "/terms-and-conditions"];
  for (const path of kept) {
    assert.equal(move(path), null, path);
    if (path !== "/") assert.equal(move(`${path}/`), path);
  }
  assert.equal(move("/20OFF"), "/20off");
  assert.equal(move("/20Off/"), "/20off");
  for (const [from, to] of [["/shop/", "/product-type/movies"], ["/shop", "/product-type/movies"], ["/product-type/regular/", "/product-type/movies"],
    ["/shop/page/3/", "/product-type/movies?page=3"], ["/product-type/tv-shows/page/2/?orderby=name", "/product-type/tv-shows?orderby=name&page=2"],
    ["/my-account/edit-address/billing/", "/my-account/addresses/billing"], ["/my-account/view-order/123/", "/my-account/orders"],
    ["/my-account/customer-logout/?_wpnonce=1f", "/my-account/log-out?_wpnonce=1f"],
    ["/product-category/4k/", "/product-type/movies"], ["/?s=dune&post_type=product", "/product-type/movies?s=dune"]] as const) {
    assert.equal(move(from), to, from);
    assert.equal(move(to), null, to);
  }
});

test("add-to-cart links go to the title, the films or the plans", () => {
  assert.equal(move("/product/dune/?add-to-cart=12&quantity=1&attribute_pa_format=4k"), "/product/dune");
  assert.equal(move("/?add-to-cart=12"), "/product-type/movies");
  assert.equal(move("/checkout/?add-to-cart=12"), "/subscribe");
  assert.equal(move("/cart/?add-to-cart=12"), "/cart");
  assert.equal(move("/product-type/movies/?add-to-cart=12&format=4k"), "/product-type/movies?format=4k");
});

test("other queries are left exactly as they are", () => {
  assert.equal(move("/product-type/movies?format=4k,dvd&s=a%20b"), null);
  assert.equal(move("/product-type/movies/?format=4k,dvd&s=a%20b"), "/product-type/movies?format=4k,dvd&s=a%20b");
});
