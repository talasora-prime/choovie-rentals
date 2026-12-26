import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIp, clientKey } from "../../src/lib/client-ip";

const CADDY = "192.168.252.32";
const CF = "172.70.1.2";
const from = (forwarded: string | null, cf?: string, trusted = CADDY) =>
  clientIp(new Headers({ ...(forwarded ? { "x-forwarded-for": forwarded } : {}), ...(cf ? { "cf-connecting-ip": cf } : {}) }), trusted);

test("through Cloudflare and Caddy, CF-Connecting-IP is the visitor", () => {
  assert.equal(from(CF, "198.51.100.5"), "198.51.100.5");
  assert.equal(from(`6.6.6.6, 198.51.100.5, ${CF}, ${CADDY}`, "198.51.100.5"), "198.51.100.5");
  assert.equal(from("2606:4700::1", "2001:db8::7"), "2001:db8::7");
  assert.equal(from(`::ffff:${CF}`, "198.51.100.5"), "198.51.100.5");
});

test("a visitor who goes around Cloudflare cannot choose an address", () => {
  assert.equal(from("198.51.100.9", "1.1.1.1"), "198.51.100.9");
  assert.equal(from(`${CF}, 198.51.100.9`, "1.1.1.1"), "198.51.100.9");
  assert.equal(from(`6.6.6.6, 198.51.100.9:4711, ${CADDY}`), "198.51.100.9");
});

test("nothing is believed without a trusted proxy, and broken headers give one shared bucket", () => {
  assert.equal(from("198.51.100.5", "198.51.100.5", ""), "unknown");
  assert.equal(from(null, "198.51.100.5"), "unknown");
  assert.equal(from(CADDY, "198.51.100.5"), "unknown");
  assert.equal(from("198.51.100.5, garbage"), "unknown");
  assert.equal(from(CF, "garbage"), CF);
});

test("one IPv6 network counts as one visitor", () => {
  const key = (ip: string) => clientKey(new Headers({ "x-forwarded-for": CF, "cf-connecting-ip": ip }), CADDY);
  assert.equal(key("2001:db8:1:2:aaaa::1"), "2001:db8:1:2::/64");
  assert.equal(key("2001:0db8:0001:0002:bbbb:0:0:9"), "2001:db8:1:2::/64");
  assert.equal(key("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(key("198.51.100.5"), "198.51.100.5");
});
