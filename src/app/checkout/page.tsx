import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import { EmptyCart } from "@/components/cart/EmptyCart";
import { resolveCartMemberId } from "@/lib/cart/member";
import { getCart } from "@/lib/cart/service";
import type { CartLine } from "@/lib/cart/types";
import { getRentalStore, isTestRentalStore } from "@/lib/cart/store";
import { resumePriorityCheckout } from "@/lib/checkout/service";
import { parseLineQuery, selectMemberLines } from "@/lib/checkout/selection";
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

function CheckoutBlocked({ message }: { message: string }) {
  return (
    <section className="w-full px-4 py-10 sm:py-12 xl:px-28">
      <h1 className="text-3xl font-bold sm:text-4xl">Checkout</h1>
      <p role="alert" className="mt-6 max-w-xl text-sm">
        {message}
      </p>
      <Link href="/cart" className="btn mt-6">
        Return to cart
      </Link>
    </section>
  );
}

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams?: Promise<{ order?: string | string[]; lines?: string | string[] }>;
} = {}) {
  const memberId = await resolveCartMemberId();
  if (!memberId) redirect("/my-account?next=/checkout");
  const store = getRentalStore();
  const params = await searchParams;
  const requested = params?.order;
  const orderId = (Array.isArray(requested) ? requested[0] : requested)?.trim() ?? "";
  const placedOrder = ORDER_ID.test(orderId) ? await store.findOrderById(memberId, orderId) : null;
  const cart = await getCart(memberId, store);
  const query = parseLineQuery(params?.lines);
  const resume = placedOrder || isTestRentalStore() || query.status === "invalid"
    ? null
    : await resumePriorityCheckout(memberId, store, query.status === "ready" ? query.ids : undefined);
  let blocked = "";
  let lines: CartLine[] = [];
  if (placedOrder) {
    lines = placedOrder.lines;
  } else if (resume) {
    lines = resume.lines;
  } else if (query.status === "invalid") {
    blocked = query.error;
  } else if (query.status === "ready") {
    if (cart.lines.length === 0) blocked = "Choose discs that are still in your cart.";
    else {
      const selected = selectMemberLines(cart.lines, query.ids);
      if (!selected.ok) blocked = selected.error;
      else lines = selected.lines;
    }
  } else if (cart.count === 0) {
    return (
      <>
        <h1 className="px-4 pt-10 text-3xl font-bold sm:text-4xl xl:px-28">Checkout</h1>
        <EmptyCart />
        <p className="px-6 pb-10"><a href="/cart" className="btn inline-flex">Back to cart</a></p>
      </>
    );
  } else {
    blocked = "Choose which discs to check out. Checkout does not order every disc in your cart.";
  }
  if (!placedOrder && !resume && lines.length === 0 && !blocked) redirect("/cart");
  if (blocked) return <CheckoutBlocked message={blocked} />;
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
      lines={lines}
      initialBilling={placedOrder?.billing ?? resume?.billing ?? draftFromSaved(email, saved.find((address) => address.kind === "billing"))}
      initialDelivery={placedOrder?.delivery ?? resume?.delivery ?? draftFromSaved(email, saved.find((address) => address.kind === "shipping"))}
      publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
      resume={resume ? { clientSecret: resume.clientSecret, paymentIntentId: resume.paymentIntentId, idempotencyKey: resume.idempotencyKey } : null}
      placedOrder={placedOrder}
    />
  );
}
