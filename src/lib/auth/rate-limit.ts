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

/** Records the attempt and returns false when the identifier or IP is over its limit. */
export function allowResetRequest(identifier: string, ip: string | null, now = Date.now()): boolean {
  const idKey = `id:${identifier.trim().toLowerCase()}`;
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

/** Client IP from the reverse proxy header, else null. Used only as a rate limit key. */
export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || null;
}
