import { Suspense } from "react";
import type { Metadata } from "next";
import { boxWords, trayOrders } from "@/components/account/box-words";
import { plural } from "@/components/account/format";
import { QueueBoard } from "@/components/queue/QueueBoard";
import { QueueSkeleton } from "@/components/queue/QueueSkeleton";
import { BoxTray, ButtonLink, EmptyState } from "@/components/ui";
import { getSessionMember } from "@/lib/account/member";
import { readUnpaidMonth } from "@/lib/account/renewal";
import { orderBeingBuilt } from "@/lib/cart/service";
import { readQueue } from "@/lib/queue/queue";
import { discsOnShelf } from "@/lib/queue/suggest";
import { orderStatus } from "@/lib/queue/status";
import { readRentalState } from "@/lib/rentals/state";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ title: "Movie Queue", path: "/movie-que", personal: true });

export default async function Page() {
  const member = await getSessionMember();
  return <div className="ui-wrap">{member ? <Suspense fallback={<QueueSkeleton />}><Queue memberId={member.id} /></Suspense> : <SignedOut />}</div>;
}

async function Queue({ memberId }: { memberId: string }) {
  const [state, queue, unpaid] = await Promise.all([readRentalState(memberId), readQueue(memberId), readUnpaidMonth(memberId)]);
  const next = orderBeingBuilt(state);
  const shelf = queue.filter((disc) => disc.state === "ready").length < next.size ? await discsOnShelf(memberId) : [];
  const open = state.live.find((box) => box.status === "open" && box.orders.length > 0 && box.orders.length < box.ordersNeeded) ?? null;
  const boxes = state.live.filter((box) => box !== open).map((box) => ({ number: box.number, label: boxWords(box).label }));
  return (
    <>
      <div className="qb-title">
        <h1 className="ui-h1">Movie Queue</h1>
        {queue.length > 0 ? <p>{plural(queue.length, "disc")}</p> : null}
      </div>
      <QueueBoard queue={queue} next={next} status={orderStatus(state, unpaid)} placed={trayOrders(open, next.size).slice(0, open?.orders.length ?? 0)} boxes={boxes} shelf={shelf} />
    </>
  );
}

function SignedOut() {
  return (
    <>
      <div className="qb-title"><h1 className="ui-h1">Movie Queue</h1></div>
      <div className="qb qb-out">
        <div className="qb-side"><div className="qb-box"><BoxTray orders={trayOrders(null, 6).map((order) => ({ ...order, note: "6 discs" }))} label="An empty box with two orders of 6 discs" /></div></div>
        <EmptyState title="Log in to use your Movie Queue" action={<div className="flex flex-wrap gap-3"><ButtonLink look="primary" href="/my-account?next=/movie-que">Log in</ButtonLink><ButtonLink href="/subscribe">See plans</ButtonLink></div>}>
          Put the discs you want in order. The first ones fill your next box.
        </EmptyState>
      </div>
    </>
  );
}
