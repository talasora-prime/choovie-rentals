import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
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

export default async function CheckoutPage() {
  const memberId = await resolveCartMemberId();
  if (!memberId) redirect("/my-account?next=/checkout");
  const store = getRentalStore();
  const cart = await getCart(memberId, store);
  const resume = isTestRentalStore() ? null : await resumePriorityCheckout(memberId, store);
  if (cart.count === 0 && !resume) redirect("/cart");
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
      lines={cart.lines.length > 0 ? cart.lines : (resume?.lines ?? [])}
      initialBilling={resume?.billing ?? draftFromSaved(email, saved.find((address) => address.kind === "billing"))}
      initialDelivery={resume?.delivery ?? draftFromSaved(email, saved.find((address) => address.kind === "shipping"))}
      publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
      resume={resume ? { clientSecret: resume.clientSecret, paymentIntentId: resume.paymentIntentId, idempotencyKey: resume.idempotencyKey } : null}
    />
  );
}
