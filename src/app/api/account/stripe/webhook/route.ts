import type Stripe from "stripe";
import { receiveStripeEvent, type StripeEvent } from "@/lib/account/stripe-events";
import { stripe, stripeTestConfigured } from "@/lib/stripe";

const refuse = (error: string, status: number) => Response.json({ error }, { status });

/** Only Stripe can sign these. Test mode only: an event from live mode is refused even with a good signature. */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!stripeTestConfigured() || !secret) return refuse("Stripe test payments are not connected.", 503);
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return refuse("The signature was not accepted.", 400);
  }
  if (event.livemode) return refuse("Live payments are not accepted.", 400);
  return Response.json({ result: await receiveStripeEvent(event as unknown as StripeEvent) });
}
