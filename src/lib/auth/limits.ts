// How often somebody may try. Counted per visitor address and per name, so neither one address nor many can guess on.
import { clientKey, UNKNOWN_CLIENT } from "@/lib/client-ip";
import { clearRateLimit, giveBack, isRemembered, rateLimit, remember, type RateLimitResult } from "@/lib/rate-limit";
import { cleanText } from "@/lib/text";
import { normalizeEmail } from "./identifiers";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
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

/** Cleaned like findUserByIdentifier does it, so every spelling that finds an account counts as the same name. */
const nameKey = (identifier: string) => normalizeEmail(cleanText(identifier)).slice(0, 254);
const loginKey = (identifier: string, client: string) => `login:${client}:${nameKey(identifier)}`;

const homeKey = (name: string, client: string) => `login-home:${client}:${nameKey(name)}`;

/**
 * The last limit is for one name from everywhere, so many addresses can't guess on. A stranger can use it up, and that must
 * not lock the member out: it does not count where this member logged in before. The first two always count.
 */
export async function allowLogin(identifier: string, headers: Headers): Promise<boolean> {
  const client = clientKey(headers);
  const here = await allowed([
    [`login-ip:${client}`, perVisitor(client, 50), 15 * MINUTE],
    [loginKey(identifier, client), 10, 15 * MINUTE],
  ]);
  if (!here) return false;
  return (client !== UNKNOWN_CLIENT && (await isRemembered(homeKey(identifier, client)))) || allowed([[`login-name:${nameKey(identifier)}`, 100, HOUR]]);
}

export function forgetLoginTries(identifier: string, headers: Headers): Promise<void> {
  return clearRateLimit(loginKey(identifier, clientKey(headers)));
}

/** This member was here: a right password, or a new one through the emailed link. */
export async function rememberHome(member: { email: string; username: string }, headers: Headers): Promise<void> {
  const client = clientKey(headers);
  if (client === UNKNOWN_CLIENT) return;
  for (const name of [member.email, member.username]) await remember(homeKey(name, client), 60 * DAY);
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

const secondStepTries = (memberId: string): Try[] => [[`second-step:${memberId}`, 10, 15 * MINUTE], [`second-step-day:${memberId}`, 60, DAY]];
/** Guessing the six digits with a stolen password. A right code starts the count again. */
export const allowSecondStep = (memberId: string): Promise<boolean> => allowed(secondStepTries(memberId));
export async function forgetSecondStepTries(memberId: string): Promise<void> {
  for (const [key] of secondStepTries(memberId)) await clearRateLimit(key);
}

/** The link to confirm an email address, sent once more. */
export function allowConfirmLink(memberId: string): Promise<boolean> {
  return allowed([
    [`confirm:${memberId}`, 1, MINUTE],
    [`confirm-day:${memberId}`, 5, DAY],
  ]);
}

/** Card testing: many cards tried on one account. */
export function allowCardTry(memberId: string): Promise<boolean> {
  return allowed([[`card:${memberId}`, 15, HOUR]]);
}

/** Guessing discount codes, per address and per member. A good code gives its try back, so only wrong ones add up. */
export async function tryCode<T extends { ok: boolean }>(memberId: string | null, headers: Headers, check: () => Promise<T>): Promise<T | null> {
  const client = clientKey(headers);
  const tries: Try[] = [
    [`code-ip:${client}`, perVisitor(client, 30), 15 * MINUTE],
    [`code-ip-day:${client}`, perVisitor(client, 200), DAY],
    ...(memberId ? ([[`code:${memberId}`, 10, 15 * MINUTE], [`code-day:${memberId}`, 50, DAY]] satisfies Try[]) : []),
  ];
  if (!(await allowed(tries))) return null;
  const result = await check();
  if (result.ok) for (const [key] of tries) await giveBack(key);
  return result;
}

/** The search field asks at most every 90 ms while somebody types. Ten a second for a whole minute is no person. */
export function allowSearch(headers: Headers): Promise<RateLimitResult> {
  const client = clientKey(headers);
  return rateLimit({ key: `search:${client}`, limit: perVisitor(client, 600), windowSeconds: MINUTE });
}
