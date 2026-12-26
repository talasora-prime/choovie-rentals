import { decode } from "next-auth/jwt";

/** Remember me keeps the Auth.js session for 30 days. */
export const REMEMBER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Without Remember me the cookie ends with the browser session.
 * The JWT still expires after 12 hours so a restored browser session
 * cannot keep the longer 30-day login.
 */
export const BROWSER_SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

export const LOGIN_FAILURE = "That email and password don't match. Try again or reset your password.";

export function jwtMaxAgeSeconds(remember: boolean): number {
  return remember ? REMEMBER_MAX_AGE_SECONDS : BROWSER_SESSION_MAX_AGE_SECONDS;
}

type ParsedCookie = { name: string; value: string; attributes: string[] };

function parseSetCookie(header: string): ParsedCookie | null {
  const parts = header.split(";").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const eq = parts[0].indexOf("=");
  if (eq < 0) return null;
  return {
    name: parts[0].slice(0, eq).trim(),
    value: parts[0].slice(eq + 1).trim(),
    attributes: parts.slice(1),
  };
}

function isSessionCookieName(name: string): boolean {
  return name === "authjs.session-token" || name === "__Secure-authjs.session-token";
}

function isCleared(cookie: ParsedCookie): boolean {
  if (!cookie.value) return true;
  return cookie.attributes.some((attribute) => /^max-age=0$/i.test(attribute));
}

function withoutPersistence(attributes: string[]): string[] {
  return attributes.filter((attribute) => !/^expires=/i.test(attribute) && !/^max-age=/i.test(attribute));
}

function serialize(cookie: ParsedCookie, attributes: string[]): string {
  return [`${cookie.name}=${cookie.value}`, ...attributes].join("; ");
}

async function rememberFromCookie(cookie: ParsedCookie): Promise<boolean | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret || !cookie.value) return null;
  try {
    const token = await decode({ token: cookie.value, secret, salt: cookie.name });
    if (!token) return null;
    return Boolean(token.remember);
  } catch {
    return null;
  }
}

/** Rewrite one Set-Cookie header so Remember me controls persistence. */
export async function rewriteSetCookie(header: string, explicitRemember: boolean | null): Promise<string> {
  const cookie = parseSetCookie(header);
  if (!cookie || !isSessionCookieName(cookie.name) || isCleared(cookie)) return header;
  const remember = explicitRemember ?? (await rememberFromCookie(cookie));
  if (remember === null) return header;
  if (remember) {
    const attributes = withoutPersistence(cookie.attributes);
    attributes.push(`Max-Age=${REMEMBER_MAX_AGE_SECONDS}`);
    return serialize(cookie, attributes);
  }
  return serialize(cookie, withoutPersistence(cookie.attributes));
}

/** Apply the Remember me rule to every session cookie on an Auth.js response. */
export async function responseWithRememberPolicy(response: Response, explicitRemember: boolean | null): Promise<Response> {
  const listed = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  if (listed.length === 0) return response;
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const header of listed) {
    headers.append("set-cookie", await rewriteSetCookie(header, explicitRemember));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
