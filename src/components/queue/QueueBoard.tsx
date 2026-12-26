"use client";

import { useRouter } from "next/navigation";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BoxTray, Button, ButtonLink, catchFocus, Dialog, EmptyState, Notice, useToast, type BoxOrderView } from "@/components/ui";
import { plural } from "@/components/account/format";
import type { OrderSize } from "@/lib/cart/service";
import { startOrderAction } from "@/lib/cart/actions";
import { FORMAT_LABEL, type DiscFormat } from "@/lib/catalog/types";
import { discName, type DiscView, type FormatOption } from "@/lib/queue/disc-view";
import { insertAt, moveTo } from "@/lib/queue/order";
import { splitQueue, type QueueRow, type QueueSection } from "@/lib/queue/sections";
import type { OrderStatus } from "@/lib/queue/status";
import { likedFormat, likeFormat, playerNote } from "./format-memory";
import { OnTheShelf } from "./OnTheShelf";
import { QueueItem } from "./QueueItem";
import { useQueue, type QueueAnswer } from "./QueueProvider";
import { useDragOrder, useSlide } from "./useDragOrder";
import "./add-to-queue.css";
import "./queue-board.css";

const FormatList = lazy(() => import("./FormatList"));

export const BROWSE = "/product-type/movies";

type Props = {
  queue: DiscView[];
  next: OrderSize;
  status: OrderStatus;
  /** Orders that are already in the open box. */
  placed: BoxOrderView[];
  /** Boxes on their way, at home or coming back: one line each. */
  boxes: { number: number; label: string }[];
  /** Discs in stock that are not in the queue. */
  shelf: DiscView[];
  /** Every format of these titles, keyed by slug. */
  formats: Record<string, FormatOption[]>;
};

type Part = { key: string; head: QueueSection } | { key: string; row: QueueRow };

/** The queue as the next orders, beside the box they fill. */
export function QueueBoard({ queue, next, status, placed, boxes, shelf, formats }: Props) {
  const list = useRef<HTMLOListElement>(null);
  const router = useRouter();
  const toast = useToast();
  const board = useQueueOrder(queue);
  const [news, setNews] = useState("");
  const [menu, setMenu] = useState<DiscView | null>(null);
  const [choosing, setChoosing] = useState<DiscView | null>(null);
  const [busy, setBusy] = useState(false);
  /** What gets the focus after the next change. */
  const focus = useRef<string | null>(null);

  const drag = useDragOrder(list, board.ids, (id, place) => move(id, place));
  const split = (ids: string[]) => splitQueue(ids.flatMap((id) => board.disc(id) ?? []), next);
  const sections = split(drag.ids);
  const parts = toParts(sections);
  const order = parts.map((part) => part.key);
  // While dragging, the elements keep their old order and only their place on the screen changes.
  const still = drag.dragging ? toParts(split(board.ids)).map((part) => part.key) : order;
  const inPlace = [...parts].sort((a, b) => rank(still, a.key) - rank(still, b.key));
  useSlide(list, order.join());

  useLayoutEffect(() => {
    if (!focus.current) return;
    list.current?.querySelector<HTMLElement>(focus.current)?.focus();
    focus.current = null;
  });

  function move(id: string, place: number, keepFocus = false) {
    const to = Math.min(Math.max(0, place), board.ids.length - 1);
    if (to === board.ids.indexOf(id)) return;
    if (keepFocus) focus.current = gripOf(id);
    board.move(id, to);
    const section = split(moveTo(board.ids, board.ids.indexOf(id), to)).find((one) => one.rows.some((row) => row.disc.discId === id));
    setNews(`${discName(board.disc(id)!)} is now number ${to + 1} of ${board.ids.length}, ${section?.slot ? `in order ${section.slot}` : "for later"}.`);
  }

  function remove(disc: DiscView) {
    setNews("");
    const place = board.ids.indexOf(disc.discId);
    const near = board.ids[place + 1] ?? board.ids[place - 1];
    focus.current = near ? gripOf(near) : null;
    board.remove(disc.discId);
    if (!focus.current) catchFocus(".qb > .ui-empty h2");
    const undo = () => {
      focus.current = gripOf(disc.discId);
      board.putBack(disc.discId, place);
      setNews(`${discName(disc)} is back in your queue, number ${place + 1}.`);
    };
    toast({ text: `${discName(disc)} is out of your queue`, action: { label: "Undo", run: undo } });
  }

  /** The same title in another format, in the same place. Undo also brings back the format they liked before. */
  function change(from: DiscView, option: FormatOption, liked: DiscFormat | null = option.format) {
    const before = likedFormat();
    const to: DiscView = { ...from, discId: option.discId, format: option.format, state: from.state === "soon" ? "soon" : option.inStock ? "ready" : "out" };
    setChoosing(null);
    focus.current = `[data-row="${to.discId}"] .qb-format`;
    board.swap(from.discId, to);
    likeFormat(liked);
    const back = formats[from.slug]!.find((one) => one.discId === from.discId);
    toast({
      text: `${discName(to)} is now in your queue on ${FORMAT_LABEL[to.format]}${to.state === "out" ? ". All copies are out right now" : ""}${playerNote(to.format)}`,
      action: back ? { label: "Undo", run: () => change(to, back, before) } : undefined,
    });
  }

  function add(disc: DiscView, next: string[]) {
    board.add(disc);
    catchFocus(...next, ".qb-bar .ui-btn");
    const note = playerNote(disc.format);
    if (note) toast({ text: `${discName(disc)} is in your queue${note}` });
    setNews(`${discName(disc)} is in your queue.`);
  }

  const first = sections[0]!;
  const short = next.size - first.ready.length;
  const enough = first.ready.length >= next.fewest;

  async function placeOrder() {
    setBusy(true);
    await board.saved();
    const answer = await startOrderAction(first.ready.map((disc) => disc.discId)).catch(() => null);
    if (answer?.ok) return router.push("/checkout");
    setBusy(false);
    toast({ text: answer?.error ?? "We couldn't save that. Check your connection and try again.", tone: "bad" });
  }

  const tray = [...placed, ...sections.filter((section) => section.slot).map(toOrder)];
  const empty = board.ids.length === 0;
  return (
    <div className="qb">
      <div className="qb-side">
        <div className="qb-box">
          <BoxTray orders={tray} label="Your next box" onEmptyHref={BROWSE} />
          {status.notice ? (
            <Notice tone={status.notice.tone} title={status.notice.title} action={status.notice.action ? <ButtonLink href={status.notice.action.href} look={status.canOrder ? "secondary" : "primary"} size="sm">{status.notice.action.label}</ButtonLink> : null}>
              {status.notice.text}
            </Notice>
          ) : null}
          {boxes.length > 0 ? (
            <ul className="qb-boxes" aria-label="Your other boxes">
              {boxes.map((box) => <li key={box.number}><a href="/my-account/orders"><span>Box {box.number}</span><strong>{box.label}</strong></a></li>)}
            </ul>
          ) : null}
        </div>
        {status.canOrder && !empty ? (
          <div className="qb-bar">
            <p>
              <strong>Order {next.slot}: {first.ready.length} of {next.size} discs</strong>
              <span>{enough ? "$0.00 today, included in your plan" : `Add ${plural(short, "more disc")} to place order ${next.slot}.`}</span>
            </p>
            {enough
              ? <Button look="primary" block busy={busy} onClick={() => void placeOrder()}>Place order {next.slot} with these {first.ready.length}</Button>
              : <ButtonLink look="primary" block href={BROWSE}>Add discs</ButtonLink>}
          </div>
        ) : null}
      </div>
      {empty ? (
        <EmptyState title="Your queue is empty" action={<ButtonLink look={status.canOrder || !status.notice?.action ? "primary" : "secondary"} href={BROWSE}>Browse movies</ButtonLink>}>
          Add the discs you want to see first.
        </EmptyState>
      ) : (
        <ol className="qb-list" ref={list} data-dragging={drag.dragging ? "" : undefined} aria-label="Your queue, first disc first">
          {inPlace.map((part) => {
            const style: CSSProperties | undefined = drag.dragging ? { order: rank(order, part.key) } : undefined;
            if ("head" in part) return <SectionHead key={part.key} section={part.head} style={style} />;
            const { disc } = part.row;
            return (
              <QueueItem
                key={part.key}
                row={part.row}
                total={board.ids.length}
                style={style}
                dragged={drag.dragging === disc.discId}
                onGrip={(event) => drag.start(event, disc.discId)}
                onMove={(place) => move(disc.discId, place, true)}
                onTop={() => move(disc.discId, 0, true)}
                onMenu={() => setMenu(disc)}
                onRemove={() => remove(disc)}
                onFormat={disc.state !== "gone" && (formats[disc.slug]?.length ?? 0) > 1 ? () => setChoosing(disc) : undefined}
              />
            );
          })}
        </ol>
      )}
      {short > 0 ? <OnTheShelf discs={shelf.filter((disc) => !board.ids.includes(disc.discId)).slice(0, 8)} where="queue" onAdd={add} /> : null}
      <p className="sr-only" role="status">{news}</p>
      <Dialog open={menu !== null} onClose={() => setMenu(null)} title={menu ? `Move ${discName(menu)}` : ""} look="sheet">
        {menu ? <MoveMenu place={board.ids.indexOf(menu.discId)} last={board.ids.length - 1} onPick={(place) => { move(menu.discId, place, true); setMenu(null); }} /> : null}
      </Dialog>
      {choosing ? (
        <Suspense fallback={null}>
          <FormatList open onClose={() => setChoosing(null)} name={discName(choosing)} options={formats[choosing.slug] ?? []} comingSoon={choosing.state === "soon"} isQueued={(id) => board.ids.includes(id)} onPick={(option) => change(choosing, option)} />
        </Suspense>
      ) : null}
    </div>
  );
}

const gripOf = (id: string) => `[data-row="${id}"] .qb-grip`;
const rank = (keys: string[], key: string) => (keys.includes(key) ? keys.indexOf(key) : keys.length);

function toParts(sections: QueueSection[]): Part[] {
  return sections.flatMap((section): Part[] => {
    if (!section.slot && section.rows.length === 0) return [];
    return [{ key: `head-${section.slot ?? "later"}`, head: section }, ...section.rows.map((row) => ({ key: row.disc.discId, row }))];
  });
}

const toOrder = ({ slot, size, ready }: QueueSection): BoxOrderView => ({
  title: `Order ${slot}`,
  size,
  discs: ready.map((disc) => ({ ...disc, key: disc.discId, name: discName(disc) })),
  note: `${ready.length} of ${size} from your queue`,
});

function SectionHead({ section, style }: { section: QueueSection; style?: CSSProperties }) {
  const missing = section.size - section.ready.length;
  return (
    <li className="qb-head" style={style}>
      <h2 className="ui-h3">{section.slot ? `Order ${section.slot}` : "Later"}</h2>
      <span>{section.slot ? `${section.ready.length} of ${section.size} discs` : plural(section.rows.length, "disc")}</span>
      {section.slot && section.rows.length === 0 ? <p>The next {plural(missing, "disc")} you add go here.</p> : null}
    </li>
  );
}

/** For everybody who does not drag: tap the handle, pick a place. */
function MoveMenu({ place, last, onPick }: { place: number; last: number; onPick: (place: number) => void }) {
  const choices = [
    { label: "To the top", to: 0, off: place === 0 },
    { label: "Up one place", to: place - 1, off: place === 0 },
    { label: "Down one place", to: place + 1, off: place === last },
    { label: "To the end", to: last, off: place === last },
  ];
  return <div className="qb-menu">{choices.map((choice) => <Button key={choice.label} block disabled={choice.off} onClick={() => onPick(choice.to)}>{choice.label}</Button>)}</div>;
}

/** The order on the screen changes at once. Saves go out one after the other, and a failed one puts the order back. */
function useQueueOrder(queue: DiscView[]) {
  const store = useQueue();
  const toast = useToast();
  const router = useRouter();
  const idsOf = (discs: DiscView[]) => discs.map((disc) => disc.discId);
  const [ids, setIds] = useState(() => idsOf(queue));
  const [known, setKnown] = useState(() => new Map(queue.map((disc) => [disc.discId, disc])));
  const [seen, setSeen] = useState(queue);
  if (seen !== queue) {
    setSeen(queue);
    setIds(idsOf(queue));
    setKnown(new Map([...known, ...queue.map((disc) => [disc.discId, disc] as const)]));
  }
  const good = useRef(ids);
  const waiting = useRef(0);
  const all = useRef(known);
  useEffect(() => {
    all.current = known;
  }, [known]);
  const line = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    good.current = queue.map((disc) => disc.discId);
  }, [queue]);

  // Coming back to this page can show an old copy of it.
  const checked = useRef(false);
  useEffect(() => {
    if (!store.ready || checked.current) return;
    checked.current = true;
    if ([...store.ids].sort().join() !== [...idsOf(queue)].sort().join()) router.refresh();
  }, [store.ready, store.ids, queue, router]);

  return useMemo(() => {
    function save(next: string[], send: () => Promise<QueueAnswer>) {
      setIds(next);
      waiting.current += 1;
      line.current = line.current.then(async () => {
        const answer = await send();
        waiting.current -= 1;
        if (answer.ok) good.current = answer.ids;
        else toast({ text: answer.error, tone: "bad" });
        if (waiting.current > 0) return;
        setIds(good.current);
        if (!answer.ok || answer.ids.some((id) => !all.current.has(id))) router.refresh();
      });
    }
    return {
      ids,
      disc: (id: string) => known.get(id),
      saved: () => line.current,
      move: (id: string, place: number) => save(moveTo(ids, ids.indexOf(id), place), () => store.move(id, place)),
      remove: (id: string) => save(ids.filter((one) => one !== id), () => store.remove(id)),
      add: (disc: DiscView) => {
        setKnown((before) => new Map(before).set(disc.discId, disc));
        save([...ids, disc.discId], () => store.add(disc.discId));
      },
      swap: (from: string, to: DiscView) => {
        setKnown((before) => new Map(before).set(to.discId, to));
        save(ids.map((id) => (id === from ? to.discId : id)), () => store.swap(from, to.discId));
      },
      putBack: (id: string, place: number) => save(insertAt(good.current.filter((one) => one !== id), id, place), () => store.add(id, place)),
    };
  }, [ids, known, router, store, toast]);
}
