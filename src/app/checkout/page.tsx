import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import { OrderSkeleton } from "@/components/cart/OrderSkeleton";
import { ButtonLink, EmptyState, Notice } from "@/components/ui";
import { listAddresses } from "@/lib/account/addresses";
import { getSessionMember, type SessionMember } from "@/lib/account/member";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { orderBeingBuilt, readCart } from "@/lib/cart/service";
import { priorityCents } from "@/lib/checkout/service";
import { gatewayName } from "@/lib/payments";
import { listCards } from "@/lib/payments/cards";
import { orderStatus } from "@/lib/queue/status";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";
import { placeOrderAction } from "./actions";

export const metadata: Metadata = pageMeta({ title: "Checkout", path: "/checkout", personal: true });

export default async function Page() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/checkout");
  return <div className="ui-wrap"><Suspense fallback={<OrderSkeleton />}><Checkout member={member} /></Suspense></div>;
}

async function Checkout({ member }: { member: SessionMember }) {
  const [state, cart, unpaid, addresses, cards] = await Promise.all([
    readRentalState(member.id), readCart(member.id), readUnpaidMonth(member.id), listAddresses(member.id), listCards(member.id),
  ]);
  const { canOrder, notice } = orderStatus(state, unpaid);
  const order = orderBeingBuilt(state);
  if (!canOrder && notice) {
    return (
      <div className="ck-stop">
        <h1 className="ui-h1">Checkout</h1>
        <Notice tone={notice.tone} title={notice.title} action={notice.action ? <ButtonLink look="primary" size="sm" href={notice.action.href}>{notice.action.label}</ButtonLink> : null}>{notice.text}</Notice>
        <ButtonLink href="/movie-que">Open your queue</ButtonLink>
      </div>
    );
  }
  if (cart.length < order.fewest || cart.length > order.size) {
    return (
      <div className="ck-stop">
        <h1 className="ui-h1">Checkout</h1>
        <EmptyState title={cart.length === 0 ? "No discs in this order yet" : `Order ${order.slot}: ${cart.length} of ${order.size} discs`} action={<ButtonLink look="primary" href="/cart">Open your order</ButtonLink>}>
          {cart.length > order.size ? `Order ${order.slot} is full at ${order.size} discs. Remove ${cart.length - order.size} to place it.` : `Order ${order.slot} needs ${order.size} discs. Add ${order.size - cart.length} more.`}
        </EmptyState>
      </div>
    );
  }
  const addressOf = (kind: "shipping" | "billing") => addresses.find((address) => address.kind === kind) ?? null;
  const card = cards[0] ?? null;
  const gateway = gatewayName();
  return (
    <CheckoutForm
      orderKey={randomUUID()}
      cart={cart}
      order={order}
      priorityCents={priorityCents(state)}
      name={member.name ?? ""}
      email={member.email}
      shipping={addressOf("shipping")}
      billing={addressOf("billing")}
      paymentsOff={gateway === "off"}
      payment={gateway === "stripe" ? { card: card && { brand: card.brand, last4: card.last4 } } : null}
      place={placeOrderAction}
    />
  );
}
