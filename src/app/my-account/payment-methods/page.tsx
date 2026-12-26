import type { Metadata } from "next";
import { CardList } from "@/components/account/Cards";
import { accountMember } from "@/components/account/session";
import { ButtonLink, EmptyState, Notice } from "@/components/ui";
import { now } from "@/lib/clock";
import { gatewayName } from "@/lib/payments";
import { listCards } from "@/lib/payments/cards";
import { pageMeta } from "@/lib/seo";
import { defaultCardAction, removeCardAction } from "../actions";

export const metadata: Metadata = pageMeta({ title: "Payment methods", path: "/my-account/payment-methods", personal: true });

export default async function Page() {
  const member = await accountMember("/my-account/payment-methods");
  const cards = await listCards(member.id);
  const gateway = gatewayName();
  const connected = gateway === "stripe";
  const add = <ButtonLink href="/my-account/payment-methods/add" look={cards.length === 0 ? "primary" : "secondary"}>Add a card</ButtonLink>;
  return (
    <>
      <h1 className="acc-h1">Payment methods</h1>
      {gateway === "preview" ? <Notice title="Payments are not connected">No card is needed and none is charged.</Notice> : null}
      {gateway === "off" ? <Notice tone="warn" title="Payments are not available right now">You can&apos;t add a card at the moment. Try again later.</Notice> : null}
      {cards.length > 0 ? <CardList cards={cards} today={now()} makeDefault={defaultCardAction} remove={removeCardAction} /> : null}
      {cards.length === 0 && connected ? <EmptyState title="No card yet" action={add}>Your plan and any fees are paid with this card. We email you before we charge a fee.</EmptyState> : null}
      {cards.length > 0 && connected ? <div>{add}</div> : null}
    </>
  );
}
