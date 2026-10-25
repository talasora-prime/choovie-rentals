import { saveAddress } from "@/lib/account/addresses";
import { resolveCartMemberId } from "@/lib/cart/member";
import { assertServerOwnsPrice } from "@/lib/cart/price";
import { getCart } from "@/lib/cart/service";
import { CartError } from "@/lib/cart/types";
import { isTestRentalStore, getRentalStore } from "@/lib/cart/store";
import { placeOrder } from "@/lib/checkout/service";
import type { PostalAddress } from "@/lib/checkout/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function unauthenticated() {
  return Response.json({ error: "Sign in to continue.", code: "unauthenticated" }, { status: 401 });
}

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

export async function POST(request: Request) {
  const memberId = await resolveCartMemberId();
  if (!memberId) return unauthenticated();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return Response.json({ error: "The checkout request could not be read.", code: "bad_request" }, { status: 400 });
  }

  try {
    assertServerOwnsPrice(body);
  } catch (error) {
    if (error instanceof CartError) {
      return Response.json({ error: error.message, code: error.code }, { status: 400 });
    }
    throw error;
  }

  const result = await placeOrder(
    {
      memberId,
      idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : "",
      shippingMethod: typeof body.shippingMethod === "string" ? body.shippingMethod : "",
      billing: body.billing,
      delivery: body.delivery,
      termsAccepted: body.termsAccepted === true,
      notes: body.notes,
      lineIds: body.lineIds,
    },
    getRentalStore(),
  );

  if (!result.ok) {
    const status = result.code === "stripe_test_not_configured" || result.code === "payment_required" ? 422 : result.code === "card_declined" ? 402 : 400;
    return Response.json(
      {
        error: result.error,
        code: result.code,
        ...(result.code === "payment_required" && "paymentIntentId" in result
          ? { paymentIntentId: result.paymentIntentId, clientSecret: result.clientSecret, idempotencyKey: result.idempotencyKey }
          : {}),
      },
      { status },
    );
  }

  const cartCount = (await getCart(memberId, getRentalStore())).count;

  if (!isTestRentalStore() && !result.replayed) {
    try {
      await rememberAddress(memberId, "billing", result.order.billing);
      await rememberAddress(memberId, "shipping", result.order.delivery);
    } catch {
      // The order is already placed. Address book saving is not allowed to hide that.
    }
  }

  return Response.json({ order: result.order, replayed: result.replayed, cartCount }, { status: result.replayed ? 200 : 201 });
}
