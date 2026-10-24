/**
 * Small in-memory sliding-window limiter for password reset requests.
 * It is per process: fine for the single app container on staging. A limited
 * request still gets the same generic response, it just does nothing.
 */
type Rule = { max: number; windowMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Per identifier (email or username): 1 per minute, 5 per hour. */
export const RESET_IDENTIFIER_RULES: Rule[] = [
  { max: 1, windowMs: MINUTE },
  { max: 5, windowMs: HOUR },
];
/** Per client IP: 5 per minute, 20 per hour. */
export const RESET_IP_RULES: Rule[] = [
  { max: 5, windowMs: MINUTE },
  { max: 20, windowMs: HOUR },
];

const hits = new Map<string, number[]>();

function allowed(key: string, rules: Rule[], now: number): boolean {
  const longest = Math.max(...rules.map((r) => r.windowMs));
  const recent = (hits.get(key) ?? []).filter((t) => now - t < longest);
  hits.set(key, recent);
  return rules.every((rule) => recent.filter((t) => now - t < rule.windowMs).length < rule.max);
}

/** Normalized identifier key: trimmed and lowercased. */
export function normalizeIdentifier(identifier: string): string {
  return identifier.trim().toLowerCase();
}

/**
 * Records the attempt and returns false when the account/identifier or IP is over its limit.
 * `accountKey` should be the resolved user id when the identifier matched an account, so a
 * username and an email for the same account share one limit. For unknown identifiers pass
 * null and the normalized identifier is used instead (unknown identifiers are still limited).
 */
export function allowResetRequest(
  identifier: string,
  ip: string | null,
  now = Date.now(),
  accountKey: string | null = null,
): boolean {
  const idKey = accountKey ? `user:${accountKey}` : `id:${normalizeIdentifier(identifier)}`;
  const ipKey = ip ? `ip:${ip}` : null;
  const ok = allowed(idKey, RESET_IDENTIFIER_RULES, now) && (!ipKey || allowed(ipKey, RESET_IP_RULES, now));
  hits.get(idKey)?.push(now);
  if (ipKey) hits.get(ipKey)?.push(now);
  if (hits.size > 10_000) hits.clear();
  return ok;
}

/** Tests only. */
export function clearResetRateLimits(): void {
  hits.clear();
}

/** Shared bucket used when the client address cannot be determined safely. */
export const UNKNOWN_CLIENT = "unknown";

function normalizeIp(value: string): string {
  let ip = value.trim().toLowerCase();
  if (ip.startsWith("[") && ip.includes("]")) ip = ip.slice(1, ip.indexOf("]")); // [v6]:port
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(":")); // v4:port
  if (ip.startsWith("::ffff:") && ip.includes(".")) ip = ip.slice(7);
  return ip;
}

/** TRUSTED_PROXY: comma-separated IPs of our own reverse proxies. Empty/unset means none. */
export function trustedProxies(env: string | undefined = process.env.TRUSTED_PROXY): Set<string> {
  return new Set(
    (env ?? "")
      .split(",")
      .map(normalizeIp)
      .filter((ip) => ip.length > 0),
  );
}

/**
 * Client address used only as a rate limit key.
 *
 * Next.js App Router route handlers get a web `Request` with no socket or remote
 * address (NextRequest.ip was removed in Next 15), so the only source is headers.
 * Headers are client-controlled unless our proxy writes them, so:
 * - TRUSTED_PROXY unset: forwarded headers are ignored and every request shares
 *   the single "unknown" bucket.
 * - TRUSTED_PROXY set: X-Forwarded-For is read right to left, skipping addresses
 *   in TRUSTED_PROXY, and the first (right-most) untrusted hop is the client.
 *   Entries a client prepends sit to the left of it and are never used. If every
 *   hop is trusted or the header is missing, the "unknown" bucket is used.
 * This assumes the app is reachable only through those proxies (see APP_BIND).
 */
export function clientIp(source: Request | Headers, trusted: Set<string> = trustedProxies()): string {
  if (trusted.size === 0) return UNKNOWN_CLIENT;
  const headers = source instanceof Headers ? source : source.headers;
  const hops = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map(normalizeIp)
    .filter((ip) => ip.length > 0);
  for (let i = hops.length - 1; i >= 0; i -= 1) {
    if (!trusted.has(hops[i])) return hops[i];
  }
  return UNKNOWN_CLIENT;
}
