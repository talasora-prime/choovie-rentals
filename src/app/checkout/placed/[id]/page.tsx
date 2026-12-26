import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { boxWords, trayOrders } from "@/components/account/box-words";
import { OrderDone } from "@/components/cart/OrderDone";
import { BoxTray, ButtonLink } from "@/components/ui";
import { getSessionMember } from "@/lib/account/member";
import { readPlacedOrder } from "@/lib/checkout/service";
import { SHIPPING } from "@/lib/checkout/types";
import { dollars } from "@/lib/plans";
import { now, shopDay } from "@/lib/clock";
import { REMINDER_DAY, RETURN_DAY, RETURN_WINDOW_STARTS } from "@/lib/rentals/rules";
import { pageMeta } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/support";
import "@/components/cart/checkout.css";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = pageMeta({ title: "Order placed", path: "/checkout", personal: true });

export default async function Page({ params }: Props) {
  const { id } = await params;
  const member = await getSessionMember();
  if (!member) redirect(`/my-account?next=${encodeURIComponent(`/checkout/placed/${id}`)}`);
  const order = await readPlacedOrder(member.id, id);
  if (!order) notFound();
  const { box, delivery } = order;
  const waiting = box.status === "open";
  return (
    <div className="ui-wrap pl">
      <OrderDone />
      <div>
        <h1 className="ui-h1">Order {order.slot} is placed</h1>
        <p className="pl-lede"><strong className="text-white">{boxWords(box).label}.</strong> {boxWords(box).text}</p>
        <div className="pl-next flex flex-wrap gap-3">
          {waiting ? <ButtonLink look="primary" href="/movie-que">Fill order 2</ButtonLink> : <ButtonLink look="primary" href="/my-account/orders">See your box</ButtonLink>}
          {waiting ? <ButtonLink href="/my-account/orders">See your box</ButtonLink> : <ButtonLink href="/movie-que">Open your queue</ButtonLink>}
        </div>
      </div>
      <div className="pl-box"><BoxTray label={`Box ${box.number}`} orders={trayOrders(box, box.discsPerOrder).map((one) => (one.discs.length > 0 ? one : { ...one, note: `0 of ${one.size}` }))} /></div>
      <dl className="pl-facts">
        <div><dt>Box</dt><dd>{box.number}</dd></div>
        <div><dt>Shipping</dt><dd>{SHIPPING[box.service].name}, {SHIPPING[box.service].days} once it ships</dd></div>
        <div>
          <dt>Goes to</dt>
          <dd>{delivery.fullName}<br />{delivery.line1}{delivery.line2 ? <><br />{delivery.line2}</> : null}<br />{delivery.city}, {delivery.region} {delivery.postalCode}</dd>
        </div>
        <div><dt>Return</dt><dd>Within {RETURN_DAY} days of delivery. We remind you {RETURN_DAY - REMINDER_DAY} days before.{shopDay(now()) < RETURN_WINDOW_STARTS ? " This applies to boxes shipped on or after January 1, 2027." : ""}</dd></div>
        <div><dt>Charged</dt><dd>{order.shippingCents > 0 ? `${dollars(order.shippingCents)} for Priority Mail. Discs are included in your plan.` : "$0.00, included in your plan"}</dd></div>
        {box.shippedAt ? null : <div><dt>Change this order</dt><dd>Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> before the box ships.</dd></div>}
      </dl>
    </div>
  );
}
