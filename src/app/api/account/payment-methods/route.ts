import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { listPaymentMethods, rejectRawCard } from "@/lib/account/payment-methods";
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
  const rejected = rejectRawCard(body);
  if (rejected) return NextResponse.json({ error: rejected }, { status: 400 });
  if (!stripeTestConfigured()) {
    return NextResponse.json({ error: stripeNotConfiguredMessage() }, { status: 503 });
  }
  return NextResponse.json(
    { error: "Saving a card needs Stripe.js on the checkout card. No card was sent." },
    { status: 501 },
  );
}
