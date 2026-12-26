import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { sendHtmlUntouched, withNoTransform } from "@/lib/no-transform";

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
  for (const path of ["/", "/404"]) {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    assert.equal(response.headers.get("cache-control"), "private, no-store, no-transform", path);
  }
});
