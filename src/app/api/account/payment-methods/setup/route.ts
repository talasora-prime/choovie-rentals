import { NextResponse } from "next/server";
import { beginCardSetup } from "@/lib/account/card-setup";
import { getSessionMember } from "@/lib/account/member";
import { stripeNotConfiguredMessage } from "@/lib/account/stripe-billing";
import { stripeTestConfigured } from "@/lib/stripe";

export async function POST(request: Request) {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  if (!stripeTestConfigured()) {
    return NextResponse.json({ error: stripeNotConfiguredMessage() }, { status: 503 });
  }
  const result = await beginCardSetup(member.id, request.headers.get("idempotency-key") ?? "");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ clientSecret: result.clientSecret });
}
