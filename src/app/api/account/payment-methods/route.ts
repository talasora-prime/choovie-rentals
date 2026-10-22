import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { confirmMemberCard } from "@/lib/account/card-setup";
import { listPaymentMethods, rejectUntrustedCard } from "@/lib/account/payment-methods";
import { stripeNotConfiguredMessage } from "@/lib/account/stripe-billing";
import { stripeTestConfigured } from "@/lib/stripe";

export async function GET() {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  return NextResponse.json({ paymentMethods: await listPaymentMethods(member.id) });
}

export async function POST(request: Request) {
  const member = await getSessionMember();
  if (!member) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const rejected = rejectUntrustedCard(body);
  if (rejected) return NextResponse.json({ error: rejected }, { status: 400 });
  if (!stripeTestConfigured()) {
    return NextResponse.json({ error: stripeNotConfiguredMessage() }, { status: 503 });
  }
  const setupIntentId = (body as { setupIntentId: string }).setupIntentId;
  const result = await confirmMemberCard(member.id, setupIntentId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ paymentMethod: result.record });
}
