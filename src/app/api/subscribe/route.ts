import { NextResponse } from "next/server";
import { getSessionMember } from "@/lib/account/member";
import { contractStripePriceId } from "@/lib/account/subscription";
import { stripeNotConfiguredMessage } from "@/lib/account/stripe-billing";
import { planBySlug } from "@/lib/plans";
import { stripe, stripeTestConfigured } from "@/lib/stripe";

const COUPON_ENV = "STRIPE_COUPON_20OFF";

async function readCheckout(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = await request.json().catch(() => null);
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  }
  const form = await request.formData().catch(() => null);
  return { plan: form?.get("plan"), discount: form?.get("discount") };
}

export async function POST(request: Request) {
  const record = await readCheckout(request);
  const plan = planBySlug(record.plan);
  if (!plan) return NextResponse.json({ error: "That plan is not available." }, { status: 400 });
  const priceId = contractStripePriceId(plan);
  if (!priceId || !stripeTestConfigured()) {
    return NextResponse.json({ error: stripeNotConfiguredMessage() }, { status: 503 });
  }

  const member = await getSessionMember();
  const origin = new URL(request.url).origin;
  if (!member) {
    const next = `/api/subscribe?plan=${plan.slug}${record.discount === "20off" ? "&discount=20off" : ""}`;
    return NextResponse.redirect(new URL(`/my-account?plan=${plan.slug}&next=${encodeURIComponent(next)}`, origin), 303);
  }

  const coupon = process.env[COUPON_ENV]?.trim() ?? "";
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: member.email,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${origin}/my-account/subscriptions?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}${record.discount === "20off" ? "/20off" : "/subscribe"}`,
    metadata: { memberId: member.id, plan: plan.slug },
    subscription_data: { metadata: { memberId: member.id, plan: plan.slug } },
    ...(record.discount === "20off" && coupon.startsWith("coupon_") ? { discounts: [{ coupon }] } : {}),
  });
  if (!session.url) return NextResponse.json({ error: "The Stripe checkout did not start." }, { status: 502 });
  return NextResponse.redirect(session.url, 303);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  return POST(new Request(request.url, { method: "POST", body: JSON.stringify({ plan: url.searchParams.get("plan"), discount: url.searchParams.get("discount") }) }));
}
