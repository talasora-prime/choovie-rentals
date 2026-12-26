// The visitor's address, used as a rate limit key. Visitor -> Cloudflare -> our Caddy -> app.
//
// A web Request has no socket address, so headers are all we have, and a visitor can send any header.
// - TRUSTED_PROXY (comma-separated addresses of our own proxies) unset: nothing is believed, everybody is "unknown".
// - Set: Caddy writes X-Forwarded-For, so its right-most hop that is not one of our proxies is who really talked to Caddy.
//   If that is Cloudflare, CF-Connecting-IP is the visitor. If not, somebody went around Cloudflare and that hop is the visitor.
// The firewall must allow only those proxies to reach the app (docs/DEPLOY.md, deploy/vm-setup.sh).
import { BlockList, isIP } from "node:net";

export const UNKNOWN_CLIENT = "unknown";

// https://www.cloudflare.com/ips-v4 and /ips-v6, read 2026-12-26. The list changes about once in several years.
const CLOUDFLARE = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20",
  "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13",
  "131.0.72.0/22", "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];
const family = (ip: string) => (isIP(ip) === 6 ? "ipv6" : "ipv4");
const cloudflare = new BlockList();
for (const range of CLOUDFLARE) {
  const [network, bits] = range.split("/");
  cloudflare.addSubnet(network!, Number(bits), family(network!));
}

/** A plain address in lower case, or null when the text is not an address. Accepts "[v6]:port", "v4:port" and "::ffff:v4". */
function cleanIp(value: string): string | null {
  let ip = value.trim().toLowerCase();
  if (ip.startsWith("[") && ip.includes("]")) ip = ip.slice(1, ip.indexOf("]"));
  else if (/^[\d.]+:\d+$/.test(ip)) ip = ip.slice(0, ip.indexOf(":"));
  if (ip.startsWith("::ffff:") && ip.includes(".")) ip = ip.slice(7);
  return isIP(ip) ? ip : null;
}

const ipList = (value: string) => value.split(",").map(cleanIp);

export function clientIp(source: Request | Headers, trustedProxy = process.env.TRUSTED_PROXY ?? ""): string {
  const trusted = new Set(ipList(trustedProxy).filter((ip) => ip !== null));
  if (trusted.size === 0) return UNKNOWN_CLIENT;
  const headers = source instanceof Headers ? source : source.headers;
  const hop = ipList(headers.get("x-forwarded-for") ?? "").findLast((ip) => ip === null || !trusted.has(ip));
  if (!hop) return UNKNOWN_CLIENT;
  if (!cloudflare.check(hop, family(hop))) return hop;
  return cleanIp(headers.get("cf-connecting-ip") ?? "") ?? hop;
}

/** Key for a per-visitor limit. One IPv6 home or phone owns a whole /64, so those addresses count as one. */
export function clientKey(source: Request | Headers, trustedProxy?: string): string {
  const ip = clientIp(source, trustedProxy);
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}
