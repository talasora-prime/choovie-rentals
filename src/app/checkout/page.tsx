import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import { EmptyCart } from "@/components/cart/EmptyCart";
import { resolveCartMemberId } from "@/lib/cart/member";
import { getCart } from "@/lib/cart/service";
import { getRentalStore, isTestRentalStore } from "@/lib/cart/store";
import { resumePriorityCheckout } from "@/lib/checkout/service";
import type { PostalAddress } from "@/lib/checkout/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Checkout" };

function draftFromSaved(
  email: string,
  saved: { fullName: string; line1: string; line2: string | null; city: string; region: string; postalCode: string; country: string; phone: string | null } | undefined,
): PostalAddress | undefined {
  if (!saved) return undefined;
  return {
    fullName: saved.fullName,
    email,
    line1: saved.line1,
    line2: saved.line2 ?? "",
    city: saved.city,
    region: saved.region,
    postalCode: saved.postalCode,
    country: saved.country,
    phone: saved.phone ?? "",
  };
}

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams?: Promise<{ order?: string | string[] }>;
} = {}) {
  const memberId = await resolveCartMemberId();
  if (!memberId) redirect("/my-account?next=/checkout");
  const store = getRentalStore();
  const requested = (await searchParams)?.order;
  const orderId = (Array.isArray(requested) ? requested[0] : requested)?.trim() ?? "";
  const placedOrder = ORDER_ID.test(orderId) ? await store.findOrderById(memberId, orderId) : null;
  const cart = await getCart(memberId, store);
  const resume = placedOrder || isTestRentalStore() ? null : await resumePriorityCheckout(memberId, store);
  if (cart.count === 0 && !resume && !placedOrder) {
    return (
      <>
        <h1 className="px-4 pt-10 text-3xl font-bold sm:text-4xl xl:px-28">Checkout</h1>
        <EmptyCart />
        <p className="px-6 pb-10"><a href="/cart" className="btn inline-flex">Back to cart</a></p>
      </>
    );
  }
  let saved: { kind: "billing" | "shipping"; fullName: string; line1: string; line2: string | null; city: string; region: string; postalCode: string; country: string; phone: string | null }[] = [];
  let email = "";
  if (!isTestRentalStore()) {
    const { listAddresses } = await import("@/lib/account/addresses");
    const { getSessionMember } = await import("@/lib/account/member");
    const member = await getSessionMember();
    email = member?.email ?? "";
    saved = member ? await listAddresses(member.id) : [];
  }
  return (
    <CheckoutForm
      lines={placedOrder?.lines.length ? placedOrder.lines : cart.lines.length > 0 ? cart.lines : (resume?.lines ?? [])}
      initialBilling={placedOrder?.billing ?? resume?.billing ?? draftFromSaved(email, saved.find((address) => address.kind === "billing"))}
      initialDelivery={placedOrder?.delivery ?? resume?.delivery ?? draftFromSaved(email, saved.find((address) => address.kind === "shipping"))}
      publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
      resume={resume ? { clientSecret: resume.clientSecret, paymentIntentId: resume.paymentIntentId, idempotencyKey: resume.idempotencyKey } : null}
      placedOrder={placedOrder}
    />
  );
}
