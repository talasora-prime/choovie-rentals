import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { sendHtmlUntouched, withNoTransform, withoutNoStore } from "@/lib/no-transform";

test("only HTML gets the word, once, and keeps what was there", () => {
  assert.equal(withNoTransform("text/html; charset=utf-8", "private, no-store"), "private, no-store, no-transform");
  assert.equal(withNoTransform("text/html", undefined), "no-transform");
  assert.equal(withNoTransform("text/html", "no-store, no-transform"), null);
  for (const type of ["text/x-component", "application/json", "text/css", undefined]) assert.equal(withNoTransform(type, "no-store"), null);
});

test("a server sends it, also when nobody calls writeHead", async (t) => {
  sendHtmlUntouched();
  sendHtmlUntouched();
  const server = createServer((request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.setHeader("Cache-Control", "private, no-store");
    if (request.url === "/404") response.writeHead(404);
    response.end("<p>ada@example.com</p>");
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((ready) => server.once("listening", ready));
  for (const path of ["/my-account", "/404", "/"]) {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    assert.equal(response.headers.get("cache-control"), path === "/" ? "private, no-transform" : "private, no-store, no-transform", path);
  }
});

test("only a public page without a login may be kept by the browser, and never by a shared cache", () => {
  const next = "private, no-cache, no-store, max-age=0, must-revalidate, no-transform";
  const kept = "private, no-cache, max-age=0, must-revalidate, no-transform";
  const send = (url: string, cookie?: string, status = 200) => withoutNoStore({ url, cookie, status }, next);
  for (const url of ["/", "/?utm=1", "/product/dune", "/product-type/movies?page=2", "/search?s=dune", "/subscribe", "/faq"]) {
    assert.equal(send(url), kept, url);
    for (const cookie of ["authjs.session-token=x", "a=b; __Secure-authjs.session-token.0=x"]) assert.equal(send(url, cookie), next, `${url} with a login`);
  }
  for (const url of ["/movie-que", "/cart", "/checkout", "/my-account", "/my-account/reset?token=x", "/staff", "/subscribe/start?plan=masterpiece", "/subscribe/welcome", "/api/queue", undefined]) assert.equal(send(url as string), next, url);
  assert.equal(send("/product/none", undefined, 404), next);
});
