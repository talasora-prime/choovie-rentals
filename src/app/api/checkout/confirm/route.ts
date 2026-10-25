import { saveAddress } from "@/lib/account/addresses";
import { resolveCartMemberId } from "@/lib/cart/member";
import { assertServerOwnsPrice } from "@/lib/cart/price";
import { getCart } from "@/lib/cart/service";
import { CartError } from "@/lib/cart/types";
import { getRentalStore, isTestRentalStore } from "@/lib/cart/store";
import { confirmPriorityPayment } from "@/lib/checkout/service";
import type { PostalAddress } from "@/lib/checkout/types";

async function rememberAddress(memberId: string, kind: "billing" | "shipping", address: PostalAddress) {
  await saveAddress(memberId, {
    kind,
    fullName: address.fullName,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    region: address.region,
    postalCode: address.postalCode,
    country: address.country || "US",
    phone: address.phone,
  });
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const memberId = await resolveCartMemberId();
  if (!memberId) return Response.json({ error: "Sign in to continue.", code: "unauthenticated" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "The checkout request could not be read.", code: "bad_request" }, { status: 400 });
  try {
    assertServerOwnsPrice(body);
  } catch (error) {
    if (error instanceof CartError) return Response.json({ error: error.message, code: error.code }, { status: 400 });
    throw error;
  }
  if (body.termsAccepted !== true) {
    return Response.json({ error: "Agree to the terms and conditions to place the order.", code: "terms_required" }, { status: 400 });
  }
  const result = await confirmPriorityPayment(
    {
      memberId,
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : "",
      paymentIntentId: typeof body.paymentIntentId === "string" ? body.paymentIntentId : "",
      shippingMethod: "priority",
      billing: body.billing,
      delivery: body.delivery,
      lineIds: Object.prototype.hasOwnProperty.call(body, "lineIds") ? body.lineIds : undefined,
    },
    getRentalStore(),
  );
  if (!result.ok) {
    const status = result.code === "card_declined" ? 402 : result.code === "payment_processing" || result.code === "payment_action_required" || result.code === "payment_canceled" ? 409 : 400;
    return Response.json({ error: result.error, code: result.code }, { status });
  }
  if (!isTestRentalStore() && !result.replayed) {
    try {
      await rememberAddress(memberId, "billing", result.order.billing);
      await rememberAddress(memberId, "shipping", result.order.delivery);
    } catch {
      // The order is already placed. Address book saving is not allowed to hide that.
    }
  }
  const cartCount = (await getCart(memberId, getRentalStore())).count;
  return Response.json({ order: result.order, replayed: result.replayed, cartCount }, { status: result.replayed ? 200 : 201 });
}
