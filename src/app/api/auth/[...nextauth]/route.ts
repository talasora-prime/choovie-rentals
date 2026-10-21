import { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { responseWithRememberPolicy } from "@/lib/auth/session-duration";

const { GET: authGet, POST: authPost } = handlers;

export async function GET(request: NextRequest) {
  return responseWithRememberPolicy(await authGet(request), null);
}

export async function POST(request: NextRequest) {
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
