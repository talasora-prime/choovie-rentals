"use server";
import { getSessionMember } from "@/lib/account/member";
import { placeOrder, type CheckoutInput, type CheckoutResult } from "@/lib/checkout/service";

/** Next.js checks that this comes from our own page. Everything in it is checked again by placeOrder. */
export async function placeOrderAction(input: CheckoutInput): Promise<CheckoutResult> {
  const member = await getSessionMember();
  if (!member) return { ok: false, error: "Log in again to place your order. Your discs stay in your queue." };
  const seen = input as Partial<CheckoutInput> | null;
  return placeOrder(member, {
    key: String(seen?.key ?? ""),
    discIds: Array.isArray(seen?.discIds) ? seen.discIds.map(String).slice(0, 20) : [],
    service: String(seen?.service ?? ""),
    shownCents: Number(seen?.shownCents ?? 0),
    shipping: seen?.shipping ?? {},
    billing: seen?.billing ?? null,
    notes: String(seen?.notes ?? ""),
    termsAccepted: seen?.termsAccepted === true,
    cardToken: seen?.cardToken ? String(seen.cardToken) : null,
  });
}
