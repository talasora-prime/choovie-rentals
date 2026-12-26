import { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { responseWithRememberPolicy } from "@/lib/auth/session-duration";

const { GET: authGet, POST: authPost } = handlers;

/**
 * What we use of Auth.js here. Not `session`: it gives a new expiry to any cookie, so a login could outlive its row in ended_logins.
 * Not `signout`: it forgets the cookie and nothing else. Logging out is logOut() in src/lib/auth/logout.ts.
 */
const OPEN = new Set(["csrf", "callback", "signin", "error", "providers"]);
const closed = (request: NextRequest) => !OPEN.has(new URL(request.url).pathname.split("/").filter(Boolean)[2] ?? "");
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  if (closed(request)) return notFound();
  return responseWithRememberPolicy(await authGet(request), null);
}

export async function POST(request: NextRequest) {
  if (closed(request)) return notFound();
  const url = new URL(request.url);
  const credentialsCallback = url.pathname.endsWith("/callback/credentials");
  let remember: boolean | null = null;
  let forwarded: NextRequest = request;
  if (credentialsCallback) {
    const body = await request.text();
    remember = new URLSearchParams(body).get("remember") === "1";
    forwarded = new NextRequest(request.url, { method: "POST", headers: request.headers, body });
  }
  return responseWithRememberPolicy(await authPost(forwarded), remember);
}
