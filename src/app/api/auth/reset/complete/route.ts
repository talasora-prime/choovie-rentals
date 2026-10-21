import { NextResponse } from "next/server";
import { completePasswordReset } from "@/lib/auth/reset";

export async function POST(request: Request) {
  let token = "";
  let password = "";
  try {
    const body = (await request.json()) as { token?: unknown; password?: unknown };
    if (typeof body.token === "string") token = body.token;
    if (typeof body.password === "string") password = body.password;
  } catch {
    token = "";
  }
  const result = await completePasswordReset(token, password);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ message: "Your password is updated. Sign in with the new password." });
}
