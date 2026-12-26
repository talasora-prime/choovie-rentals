"use client";

import { Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { plural } from "@/components/account/format";
import { OnTheShelf } from "@/components/queue/OnTheShelf";
import { stateWords } from "@/components/queue/QueueItem";
import { BoxMeter, Button, ButtonLink, catchFocus, EmptyState, FormatMark, Notice, Poster, useToast } from "@/components/ui";
import type { OrderSize } from "@/lib/cart/service";
import { fillOrderAction, moveBackAction, putBackAction, type CartAnswer } from "@/lib/cart/actions";
import { discName, type DiscView } from "@/lib/queue/disc-view";
import type { OrderStatus } from "@/lib/queue/status";
import "./cart.css";

type Props = {
  cart: DiscView[];
  order: OrderSize;
  /** Discs in the queue that could fill the free places now. */
  waiting: number;
  status: OrderStatus;
  /** Discs in stock, when the queue can't complete the order. */
  shelf: DiscView[];
};

/** The discs of the order being built. They stay in the queue until the order is placed. */
export function CartBoard({ cart, order, waiting, status, shelf }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const free = order.size - cart.length;
  const stuck = cart.filter((disc) => disc.state !== "ready");
  const enough = cart.length >= order.fewest && free >= 0;
  const canFill = Math.min(free, waiting);
  const wait = busy !== null || refreshing;

  // The list comes back from the server without the pressed button: then the focus goes to the next one, and the change is said.
  const after = useRef<{ focus: string[]; news?: string } | null>(null);
  const [news, setNews] = useState("");
  useEffect(() => {
    if (wait || !after.current) return;
    const { focus, news } = after.current;
    after.current = null;
    if (news !== undefined) setNews(`${news}Order ${order.slot} has ${cart.length} of ${order.size} discs.`);
    catchFocus(...focus);
  });

  async function run(name: string, action: () => Promise<CartAnswer>, then: NonNullable<typeof after.current>, done?: () => void) {
    setBusy(name);
    const answer = await action().catch(() => null);
    setBusy(null);
    after.current = answer?.ok ? then : { focus: then.focus };
    if (!answer?.ok) toast({ text: answer?.error ?? "We couldn't save that. Check your connection and try again.", tone: "bad" });
    else done?.();
    startRefresh(() => router.refresh());
  }

  const backButton = (disc: DiscView | undefined) => (disc ? [`[data-disc="${disc.discId}"] .od-back`] : []);
  const moveBack = (disc: DiscView, index: number) =>
    run(disc.discId, () => moveBackAction(disc.discId), { focus: backButton(cart[index + 1] ?? cart[index - 1]) }, () =>
      toast({ text: `${discName(disc)} is back in your queue`, action: { label: "Undo", run: () => void run("undo", () => putBackAction(disc.discId), { focus: backButton(disc), news: `${discName(disc)} is in your order again. ` }) } }));

  /** Every disc that can't ship goes back in one step. */
  const moveStuck = () =>
    run("stuck", async () => {
      for (const disc of stuck) {
        const answer = await moveBackAction(disc.discId);
        if (!answer.ok) return answer;
      }
      return { ok: true };
    }, { focus: [".od-side .ui-btn-primary", ".od-back"] }, () => toast({ text: `${stuck.length === 1 ? discName(stuck[0]!) : plural(stuck.length, "disc")} moved back to your queue` }));

  const notice = status.notice && !status.canOrder ? status.notice : null;
  const fill = canFill > 0 ? (
    <Button look={cart.length === 0 || (!notice && stuck.length === 0) ? "primary" : "secondary"} busy={busy === "fill"} aria-disabled={wait || undefined} onClick={() => { if (!wait) void run("fill", fillOrderAction, { focus: [".od-side .ui-btn-primary"], news: "" }); }}>
      {cart.length === 0 ? `Add ${canFill} from your queue` : "Fill the rest from my queue"}
    </Button>
  ) : null;

  return (
    <>
      <div className="od-title">
        <h1 className="ui-h1">Cart</h1>
        <p>Order {order.slot}: {cart.length} of {order.size} discs</p>
      </div>
      {notice ? <Notice tone={notice.tone} title={notice.title} action={notice.action ? <ButtonLink href={notice.action.href} look="primary" size="sm">{notice.action.label}</ButtonLink> : null}>{notice.text}</Notice> : null}
      {stuck.length > 0 ? (
        <Notice tone="warn" title={`${plural(stuck.length, "disc")} can't ship now`} action={<Button look="primary" size="sm" busy={busy === "stuck"} aria-disabled={wait || undefined} onClick={() => { if (!wait) void moveStuck(); }}>{stuck.length === 1 ? "Move it back to queue" : "Move them back to queue"}</Button>}>
          Then add {stuck.length === 1 ? "another disc" : "other discs"} to this order.
        </Notice>
      ) : null}
      {cart.length === 0 ? (
        <EmptyState title="No discs in this order yet" action={<div className="flex flex-wrap gap-3">{fill}<ButtonLink href={canFill > 0 ? "/movie-que" : "/product-type/movies"} look={canFill > 0 ? "secondary" : "primary"}>{canFill > 0 ? "Open your queue" : "Browse movies"}</ButtonLink></div>}>
          {canFill > 0 ? "They come from your queue, first disc first." : "Add discs to your queue first."}
        </EmptyState>
      ) : (
        <div className="od">
          <ul className="od-discs" aria-label={`Discs in order ${order.slot}`} aria-busy={refreshing}>
            {cart.map((disc, index) => (
              <li key={disc.discId} data-disc={disc.discId} data-stuck={disc.state === "ready" ? undefined : ""}>
                <Poster posterKey={disc.posterKey} color={disc.posterColor} alt="" sizes="64px" />
                <div>
                  <Link href={`/product/${disc.slug}`} prefetch={false}>{disc.name}</Link>
                  <p><FormatMark format={disc.format} />{disc.discLabel ? <span>{disc.discLabel}</span> : null}</p>
                  {disc.state === "ready" ? null : <p className="od-note">{disc.state === "out" ? "Just went out of stock. Swap it for another disc." : stateWords(disc)}</p>}
                </div>
                <button type="button" className="od-back" aria-disabled={wait || undefined} onClick={() => { if (!wait) void moveBack(disc, index); }}>
                  <Undo2 aria-hidden="true" size={19} /><span>Back to queue</span><span className="sr-only">: {discName(disc)}</span>
                </button>
              </li>
            ))}
            {Array.from({ length: Math.max(0, free) }, (_, index) => <li key={`free-${index}`} className="od-free" aria-hidden="true"><span /><p>Place {cart.length + index + 1}</p></li>)}
          </ul>
          <aside className="od-side" aria-label="Your order">
            <BoxMeter label={`Order ${order.slot}`} orders={[{ title: `Order ${order.slot}`, size: order.size, note: `${cart.length} of ${order.size} discs`, discs: cart.map((disc) => ({ ...disc, key: disc.discId })) }]} />
            <p className="od-total"><strong>$0.00 today</strong><span>Included in your plan</span></p>
            {free > 0 && !enough ? <p>Order {order.slot} needs {order.size} discs. Add {free} more.</p> : null}
            {free < 0 ? <p className="od-note">Order {order.slot} is full at {order.size} discs. Move {plural(-free, "disc")} back to your queue.</p> : null}
            <div className="od-actions">
              {free > 0 ? fill : null}
              {enough && stuck.length === 0 && status.canOrder ? <ButtonLink look="primary" href="/checkout">Go to checkout</ButtonLink> : null}
              <ButtonLink look={free > 0 && !fill && stuck.length === 0 ? "primary" : "secondary"} href={free > 0 && !fill ? "/product-type/movies" : "/movie-que"}>{free > 0 && !fill ? "Add discs" : "Open your queue"}</ButtonLink>
            </div>
          </aside>
        </div>
      )}
      <OnTheShelf discs={shelf} where="order" busy={wait} onAdd={(disc, next) => void run(disc.discId, () => putBackAction(disc.discId), { focus: [...next, ".od-side .ui-btn-primary"], news: `${discName(disc)} is in your order. ` })} />
      <p className="sr-only" role="status">{news}</p>
    </>
  );
}
