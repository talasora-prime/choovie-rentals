import { NextResponse } from "next/server";
import { requestPasswordReset, RESET_REQUEST_MESSAGE } from "@/lib/auth/reset";

export async function POST(request: Request) {
  let identifier = "";
  try {
    const body = (await request.json()) as { identifier?: unknown };
    if (typeof body.identifier === "string") identifier = body.identifier;
  } catch {
    identifier = "";
  }
  if (!identifier.trim()) {
    return NextResponse.json({ error: "Enter your username or email." }, { status: 400 });
  }
  await requestPasswordReset(identifier);
  return NextResponse.json({ message: RESET_REQUEST_MESSAGE });
}
