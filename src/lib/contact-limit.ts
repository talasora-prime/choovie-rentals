// How often one visitor may use the contact form. In memory: enough for one app process.
import { clientIp } from "@/lib/auth/rate-limit";

const MINUTE = 60_000;
type Rule = { max: number; windowMs: number };

const EMAIL_RULES: Rule[] = [{ max: 3, windowMs: 10 * MINUTE }];
const IP_RULES: Rule[] = [
  { max: 10, windowMs: 10 * MINUTE },
  { max: 30, windowMs: 60 * MINUTE },
];

const hits = new Map<string, number[]>();

function hasRoom(key: string, rules: Rule[], at: number): boolean {
  const longest = Math.max(...rules.map((rule) => rule.windowMs));
  const recent = (hits.get(key) ?? []).filter((stamp) => at - stamp < longest);
  hits.set(key, recent);
  return rules.every((rule) => recent.filter((stamp) => at - stamp < rule.windowMs).length < rule.max);
}

/** Only accepted messages count, so a refused retry does not make the wait longer. */
export function allowContact(email: string, source: Request, at = Date.now()): boolean {
  if (hits.size > 10_000) hits.clear();
  const emailKey = `email:${email.toLowerCase()}`;
  const ipKey = `ip:${clientIp(source)}`;
  if (!hasRoom(emailKey, EMAIL_RULES, at) || !hasRoom(ipKey, IP_RULES, at)) return false;
  hits.get(emailKey)!.push(at);
  hits.get(ipKey)!.push(at);
  return true;
}

/** Tests only. */
export function clearContactLimits(): void {
  hits.clear();
}
