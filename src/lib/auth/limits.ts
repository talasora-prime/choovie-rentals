// How often somebody may try. Counted per visitor address and per name, so neither one address nor many can guess on.
import { clientKey, UNKNOWN_CLIENT } from "@/lib/client-ip";
import { clearRateLimit, rateLimit } from "@/lib/rate-limit";
import { normalizeEmail } from "./identifiers";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
export const TOO_MANY = "Too many tries. Wait 15 minutes, then try again.";

type Try = [key: string, limit: number, windowSeconds: number];

/** Without a trusted proxy every visitor looks the same. Then the limit per address must fit all of them together. */
const perVisitor = (client: string, limit: number) => (client === UNKNOWN_CLIENT ? limit * 20 : limit);

async function allowed(tries: Try[]): Promise<boolean> {
  for (const [key, limit, windowSeconds] of tries) {
    if (!(await rateLimit({ key, limit, windowSeconds })).allowed) return false;
  }
  return true;
}

const nameKey = (identifier: string) => normalizeEmail(identifier).slice(0, 254);
const loginKey = (identifier: string, client: string) => `login:${client}:${nameKey(identifier)}`;

export function allowLogin(identifier: string, headers: Headers): Promise<boolean> {
  const client = clientKey(headers);
  return allowed([
    [`login-ip:${client}`, perVisitor(client, 50), 15 * MINUTE],
    [loginKey(identifier, client), 10, 15 * MINUTE],
    [`login-name:${nameKey(identifier)}`, 100, HOUR],
  ]);
}

export function forgetLoginTries(identifier: string, headers: Headers): Promise<void> {
  return clearRateLimit(loginKey(identifier, clientKey(headers)));
}

export function allowRegister(headers: Headers): Promise<boolean> {
  const client = clientKey(headers);
  return allowed([[`register:${client}`, perVisitor(client, 10), HOUR]]);
}

/** Per visitor. Per account it is one link a minute and five an hour, see allowResetFor. */
export function allowResetRequest(headers: Headers): Promise<boolean> {
  const client = clientKey(headers);
  return allowed([
    [`reset-ip:${client}`, perVisitor(client, 5), MINUTE],
    [`reset-ip-hour:${client}`, perVisitor(client, 20), HOUR],
  ]);
}

export function allowResetFor(memberId: string): Promise<boolean> {
  return allowed([
    [`reset:${memberId}`, 1, MINUTE],
    [`reset-hour:${memberId}`, 5, HOUR],
  ]);
}

/** Guessing the current password from a stolen, open session. */
export function allowPasswordCheck(memberId: string): Promise<boolean> {
  return allowed([[`password:${memberId}`, 10, 15 * MINUTE]]);
}

/** Card testing: many cards tried on one account. */
export function allowCardTry(memberId: string): Promise<boolean> {
  return allowed([[`card:${memberId}`, 15, HOUR]]);
}
