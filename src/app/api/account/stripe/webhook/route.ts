import { NextResponse } from "next/server";
import { stripeNotConfiguredMessage } from "@/lib/account/stripe-billing";
import { receiveAccountWebhook } from "@/lib/account/stripe-events";
import { settlePriorityFromWebhook } from "@/lib/checkout/service";
import { stripe, stripeTestConfigured } from "@/lib/stripe";

export async function POST(request: Request) {
  if (!stripeTestConfigured()) {
    return NextResponse.json({ error: stripeNotConfiguredMessage() }, { status: 503 });
  }
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json(
      { error: "The Stripe webhook secret is not configured. The external call did not run." },
      { status: 503 },
    );
  }
  const signature = request.headers.get("stripe-signature") ?? "";
  const payload = await request.text();
  try {
    const event = stripe().webhooks.constructEvent(payload, signature, secret);
    // Cart settles PaymentIntents. Do not store those event ids, or a replay would skip settlement.
    if (event.type.startsWith("payment_intent.")) {
      if (event.type === "payment_intent.succeeded") {
        const result = await settlePriorityFromWebhook(event.data.object.id);
        if (!result.ok && (result.code === "payment_processing" || result.code === "payment_action_required")) {
          return NextResponse.json({ error: result.error, code: result.code }, { status: 503 });
        }
        if (result.ok) return NextResponse.json({ updated: true, duplicate: false, code: "placed" });
      }
      return NextResponse.json({ updated: false, duplicate: false });
    }
    const result = await receiveAccountWebhook({
      id: event.id,
      type: event.type,
      data: { object: event.data.object as unknown as Record<string, unknown> },
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "The webhook signature was rejected." }, { status: 400 });
  }
}
