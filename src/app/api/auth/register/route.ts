import { NextResponse } from "next/server";
import { registerMember } from "@/lib/auth/users";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter an email, username, and password." }, { status: 400 });
  }
  const record = body as Record<string, unknown>;
  const result = await registerMember({
    email: typeof record.email === "string" ? record.email : "",
    ...("username" in record ? { username: typeof record.username === "string" ? record.username : "" } : {}),
    password: typeof record.password === "string" ? record.password : "",
    displayName: typeof record.displayName === "string" ? record.displayName : "",
    plan: typeof record.plan === "string" ? record.plan : null,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, memberId: result.memberId });
}
