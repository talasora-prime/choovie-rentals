import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CartBoard } from "@/components/cart/CartBoard";
import { OrderSkeleton } from "@/components/cart/OrderSkeleton";
import { getSessionMember } from "@/lib/account/member";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { orderBeingBuilt, readCart } from "@/lib/cart/service";
import { readQueue } from "@/lib/queue/queue";
import { FORMAT_COOKIE, formatFromCookie } from "@/lib/queue/format-cookie";
import { discsOnShelf } from "@/lib/queue/suggest";
import { orderStatus } from "@/lib/queue/status";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Your order", path: "/cart", personal: true });

export default async function Page() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/cart");
  return <div className="ui-wrap"><Suspense fallback={<OrderSkeleton />}><Cart memberId={member.id} /></Suspense></div>;
}

async function Cart({ memberId }: { memberId: string }) {
  const [state, cart, queue, unpaid] = await Promise.all([readRentalState(memberId), readCart(memberId), readQueue(memberId), readUnpaidMonth(memberId)]);
  const picked = new Set(cart.map((disc) => disc.discId));
  const waiting = queue.filter((disc) => disc.state === "ready" && !picked.has(disc.discId)).length;
  const order = orderBeingBuilt(state);
  // Only when the queue can't complete the order.
  const shelf = cart.length + waiting < order.size ? await discsOnShelf(memberId, 8, formatFromCookie((await cookies()).get(FORMAT_COOKIE)?.value)) : [];
  return <CartBoard shelf={shelf} cart={cart} order={order} waiting={waiting} status={orderStatus(state, unpaid)} />;
}
