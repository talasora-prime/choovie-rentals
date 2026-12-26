import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { ActionForm } from "@/components/staff/ActionForm";
import { trackingUrl } from "@/components/account/format";
import { BoxStatus, doneText, FeeState, returnText, SERVICE } from "@/components/staff/labels";
import { Facts, StaffHead, Status, Table } from "@/components/staff/parts";
import { ScanForm } from "@/components/staff/ScanForm";
import { ButtonLink } from "@/components/ui/Button";
import { Choice, TextField } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { now, shopDay } from "@/lib/clock";
import { dollars } from "@/lib/plans";
import { paidNote } from "@/lib/rentals/cancel";
import { LABEL_FEE_DAY, PURCHASE_DAY } from "@/lib/rentals/rules";
import { requireStaff } from "@/lib/staff/access";
import { nextBox, readBox, type BoxDetail } from "@/lib/staff/boxes";
import type { BoxItem } from "@/lib/staff/box-tx";
import { dayText, timeText } from "@/lib/staff/format";
import {
  acceptSingleAction, cancelAction, chargeMissingAction, checkInAction, copyMissingAction, correctTrackingAction, declineSingleAction, deliveredAction, finishPackingAction, markLostAction, newLabelAction, packAction, reportIssueAction, returnScannedAction, shipAction, shipWithoutAction, unpackAction,
} from "../../_actions/boxes";

type Props = { params: Promise<{ number: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireStaff();
  return { title: `Box ${Number((await params).number) || ""}` };
}

const CONDITION: Record<string, string> = { ok: "Back, good", damaged: "Back, damaged", damaged_reported: "Back, damage was reported", lost: "Lost", purchased: "Purchased" };
const AWAY = ["shipped", "delivered", "returning"];

export default async function BoxPage({ params }: Props) {
  await requireStaff();
  const box = await readBox(Number((await params).number));
  if (!box) notFound();
  const { address } = box;
  const inHouse = box.status === "ready" || box.status === "packed";
  return (
    <>
      <StaffHead
        title={<>Box {box.number}</>}
        trail={[{ href: "/staff/orders", label: "Orders" }]}
        action={inHouse ? <ButtonLink href={`/staff/boxes/${box.number}/slip`} prefetch={false}>Packing slip</ButtonLink> : null}
      >
        <BoxStatus status={box.status} returns={box.returns} /> <Link className="st-link" href={`/staff/members/${box.member.id}`} prefetch={false}>{box.member.name}</Link>
      </StaffHead>
      <div className="st-split">
        <div>
          <Notes box={box} />
          <div className="st-step"><Step box={box} /></div>
          <h2 className="st-h2">Discs</h2>
          <ul className="st-discs">{(box.returns.partlyBack ? box.items.toSorted((a, b) => Number(a.settled) - Number(b.settled)) : box.items).map((item) => <Disc key={item.id} item={item} box={box} />)}</ul>
          <LeftOut box={box} />
          {box.items.length === 0 ? <p className="st-dim">No order is in this box.</p> : null}
          {box.replacementsDue.map((due) => (
            <p key={due.issueId} className="st-dim">Free replacement to add: {due.name} ({FORMAT_LABEL[due.format]}), {due.available ? `${due.available} on the shelf` : "none on the shelf, so it waits for a later box"}.</p>
          ))}
          {box.fees.length ? (
            <>
              <h2 className="st-h2">Fees</h2>
              <Table label="Fees" head={["For", { text: "Amount", className: "st-right" }, "State"]}>
                {box.fees.map((fee) => <tr key={fee.id}><td>{fee.reason}</td><td className="st-right st-num">{dollars(fee.amountCents)}</td><td><FeeState status={fee.status} /></td></tr>)}
              </Table>
              <p><Link className="st-link" href={box.fees.some((fee) => fee.status === "pending") ? "/staff/fees" : "/staff/fees?view=all"}>Open fees</Link></p>
            </>
          ) : null}
        </div>
        <aside className="st-stack">
          <div className="st-panel">
            <h2 className="st-h2">Send to</h2>
            {address ? <address className="not-italic">{address.fullName}<br />{address.line1}<br />{address.line2 ? <>{address.line2}<br /></> : null}{address.city}, {address.region} {address.postalCode}</address> : <p>No address.</p>}
            {box.addressesDiffer ? <p className="mt-2"><Status tone="warn">Order 1 had another address</Status></p> : null}
          </div>
          <Facts
            rows={[
              ["Service", SERVICE[box.service] ?? box.service], ["Plan", box.plan], ["Orders", box.shipSingle ? "1, shipped alone" : `${box.orders.length} of ${box.ordersNeeded}`],
              ["Tracking", box.trackingNumber ? <Tracking key="t" number={box.trackingNumber} /> : null], ["Return label", box.returnTrackingNumber ? <Tracking key="r" number={box.returnTrackingNumber} /> : null],
              ["Shipped", box.shippedAt && dayText(box.shippedAt)], ["Delivered", box.deliveredAt && dayText(box.deliveredAt)], ["Return", returnText(box.returns)],
              ["USPS scan", box.returnScannedAt && dayText(box.returnScannedAt)], ["Closed", box.closedAt && dayText(box.closedAt)],
            ]}
          />
          <Corrections box={box} />
          <Cancel box={box} />
        </aside>
      </div>
      <h2 className="st-h2">History</h2>
      <Table label="History" head={["When", "What", "Who"]}>
        {box.history.map((entry) => (
          <tr key={entry.id}><td className="st-num">{timeText(entry.at)}</td><td>{doneText(entry.action)}{typeof entry.data.order === "number" ? ` (order ${entry.data.order})` : ""}{typeof entry.data.code === "string" ? <> <span className="st-code">{entry.data.code}</span></> : null}{typeof entry.data.condition === "string" ? `, ${(CONDITION[entry.data.condition] ?? "").toLowerCase()}` : ""}{typeof entry.data.pauseOverruled === "string" ? `, although paused: ${entry.data.pauseOverruled}` : ""}{typeof entry.data.note === "string" && entry.data.note ? `: ${entry.data.note}` : ""}</td><td>{entry.who ?? "Daily job"}</td></tr>
        ))}
        <tr><td className="st-num">{timeText(box.openedAt)}</td><td>Box opened with order 1</td><td>{box.member.name}</td></tr>
      </Table>
    </>
  );
}

/** What the member wrote at checkout. */
function Notes({ box }: { box: BoxDetail }) {
  return box.orders.filter((order) => order.note).map((order) => <div key={order.id} className="mb-4"><Notice title={`Note from the member, order ${order.slot}`}>{order.note}</Notice></div>);
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => <section className="st-panel st-stack"><h2 className="st-h2">{title}</h2>{children}</section>;

/** The one thing to do with this box now. */
async function Step({ box }: { box: BoxDetail }) {
  const values = { boxId: box.id };
  const left = box.items.filter((item) => !item.settled).length;
  if (box.status === "open") {
    return (
      <Panel title={box.singleRequestedAt ? "The member wants order 1 alone" : "Waiting for order 2"}>
        <p>{box.singleRequestedAt ? `Asked on ${dayText(box.singleRequestedAt)}. Then no second order can join this box.` : "The box ships when both orders are in. Ship one order alone only when the member asks."}</p>
        {box.noOrder2 ? <Notice tone="warn" title={box.noOrder2 === "paused" ? "The plan is paused" : "The plan has ended"}>No second order can come now. Ask the member, then ship this order alone or cancel it.</Notice> : null}
        <ActionForm action={acceptSingleAction} values={values} button="Ship this order alone" look={box.singleRequestedAt ? "primary" : "secondary"} confirm={`Box ${box.number} then ships with one order. This cannot be undone.`}>
          {box.singleRequestedAt ? null : <TextField label="How did they ask?" name="note" placeholder="Email of January 12" autoComplete="off" maxLength={300} required />}
        </ActionForm>
        {box.singleRequestedAt ? (
          <details className="st-more">
            <summary>Say no</summary>
            <ActionForm action={declineSingleAction} values={values} button="Send the no" row>
              <TextField label="Why not?" hint="The member reads this in an email. The box then waits for order 2." name="reason" autoComplete="off" maxLength={300} required />
            </ActionForm>
          </details>
        ) : null}
      </Panel>
    );
  }
  if (box.status === "ready") {
    const packed = box.items.filter((item) => item.packed).length;
    const waiting = box.replacementsDue.filter((due) => due.available > 0).length;
    return (
      <Panel title={`Pack: ${packed} of ${box.items.length + waiting}`}>
        {box.shippingPaused ? <Paused /> : null}
        <ScanForm scan={packAction.bind(null, box.id)} />
        {packed === box.items.length && packed > 0 && waiting ? <ActionForm action={finishPackingAction} values={values} button="Pack without the replacement" /> : null}
        <details className="st-more">
          <summary>A disc is damaged or missing</summary>
          <p>Damaged: scan another copy of the same disc, and mark the damaged one under Titles and stock. Missing: press &quot;This copy is missing&quot; next to the disc. When no copy is left, you can ship without it.</p>
        </details>
        {packed ? <ActionForm action={unpackAction} values={values} button="Start over" look="quiet" confirm="Every disc is marked as not packed." /> : null}
      </Panel>
    );
  }
  if (box.status === "packed") {
    const next = await nextBox("ready", box.id);
    return (
      <Panel title="Ship">
        {box.shippingPaused ? <Paused /> : null}
        <ActionForm action={shipAction} values={values} button="Mark as shipped" look="primary" size="md">
          <TextField label="USPS tracking number" hint="Scan the shipping label. The member gets an email with this number." name="tracking" className="st-code" autoComplete="off" spellCheck={false} maxLength={60} autoFocus required />
          {box.shippingPaused ? <TextField label="Why does it ship anyway?" name="reason" autoComplete="off" maxLength={300} required /> : null}
        </ActionForm>
        <div className="st-row items-center">
          {next ? <Link className="st-link" href={`/staff/boxes/${next}`}>Pack box {next} next</Link> : null}
          <ActionForm action={unpackAction} values={values} button="Unpack" look="quiet" confirm="Every disc is marked as not packed." />
        </div>
      </Panel>
    );
  }
  if (box.status === "closed") return <Notice tone="good" title="This box is finished">Every disc is back, lost or purchased.</Notice>;
  if (box.status === "cancelled") return <Cancelled box={box} />;
  if (!AWAY.includes(box.status)) return null;
  const late = box.status === "delivered" && (box.returns.daysOut ?? 0) >= LABEL_FEE_DAY && box.returns.hasWindow;
  const partly = box.returns.partlyBack;
  const missing = box.status === "returning" && !partly && box.returns.hasWindow && (box.returns.daysOut ?? 0) >= PURCHASE_DAY;
  const [toPack, toShip] = box.status === "shipped" ? await Promise.all([nextBox("ready", box.id), nextBox("packed", box.id)]) : [null, null];
  return (
    <>
      {toPack || toShip ? <p className="st-row">{toShip ? <ButtonLink look="primary" href={`/staff/boxes/${toShip}`}>Ship box {toShip} next</ButtonLink> : null}{toPack ? <ButtonLink look={toShip ? "secondary" : "primary"} href={`/staff/boxes/${toPack}`}>Pack box {toPack} next</ButtonLink> : null}</p> : null}
      {box.status === "shipped" ? (
        <Panel title="On its way to the member">
          <ActionForm action={deliveredAction} values={values} button="Mark as delivered" row>
            <TextField label="Delivered on" hint="The return date counts from this day." name="day" type="date" defaultValue={shopDay(now())} max={shopDay(now())} min={box.shippedAt ? shopDay(box.shippedAt) : undefined} required />
          </ActionForm>
        </Panel>
      ) : null}
      {late && !box.returnTrackingNumber ? (
        <Panel title="Send a new return label">
          <p>No USPS scan by day {LABEL_FEE_DAY}. Make a label at USPS, email it to {box.member.email} and note its number here.</p>
          <ActionForm action={newLabelAction} values={values} button="Label is sent" look="primary" row><TextField label="Number of the new label" name="tracking" className="st-code" autoComplete="off" spellCheck={false} maxLength={60} required /></ActionForm>
        </Panel>
      ) : null}
      {missing ? (
        <Panel title="Scanned, but not here">
          <p>USPS scanned this return, but {left} {left === 1 ? "disc has" : "discs have"} not arrived {box.returns.daysOut} days after delivery. Mark a disc as lost below when USPS lost it. Charge the member only when they kept it.</p>
          <ActionForm action={chargeMissingAction} values={values} button="Charge the missing discs" look="danger" confirm="The member is emailed now, and the replacement cost is charged a day later." />
        </Panel>
      ) : null}
      <Panel title={box.status === "returning" ? `Check in: ${left} still out` : "The box is back?"}>
        <ScanForm scan={checkInAction} conditions={[{ value: "ok", label: "Good" }, { value: "damaged", label: "Damaged" }]} autoFocus={box.status === "returning"} />
        {box.status === "delivered" || partly ? (
          <details className="st-more">
            <summary>{partly ? "USPS scanned a second package with the rest" : "USPS scanned the return, it is still on its way"}</summary>
            <ActionForm action={returnScannedAction} values={values} button="Note the USPS scan" row>
              <TextField label="Scanned on" name="day" type="date" defaultValue={shopDay(now())} max={shopDay(now())} min={box.deliveredAt ? shopDay(box.deliveredAt) : undefined} required />
              <TextField label="Return tracking number, if you have it" name="tracking" autoComplete="off" spellCheck={false} maxLength={60} />
            </ActionForm>
          </details>
        ) : null}
      </Panel>
      {partly ? <Missing box={box} left={left} /> : null}
    </>
  );
}

/** The box came back, but not all of it. The discs that are still out come first in the list below. */
function Missing({ box, left }: { box: BoxDetail; left: number }) {
  const { daysOut, hasWindow } = box.returns;
  const values = { boxId: box.id };
  return (
    <Panel title={left === 1 ? "1 disc is missing" : `${left} discs are missing`}>
      {!box.deliveredAt ? (
        <>
          <p>Nobody noted when this box was delivered, so no return date counts for the rest.</p>
          <ActionForm action={deliveredAction} values={values} button="Save the delivery day" row>
            <TextField label="Delivered on" name="day" type="date" min={box.shippedAt ? shopDay(box.shippedAt) : undefined} max={box.returnScannedAt ? shopDay(box.returnScannedAt) : undefined} required />
          </ActionForm>
        </>
      ) : !hasWindow ? <p>This box shipped before 2027, so it has no return date. Ask {box.member.email} about the rest.</p>
        : (daysOut ?? 0) >= PURCHASE_DAY ? <p>It is day {daysOut}. Decide about the replacement cost under <Link className="st-link" href="/staff/fees">Fees</Link>. Nothing is charged before that. Mark a disc as lost below when it will not come back.</p>
        : <p>It is day {daysOut} after delivery. The member is reminded by email about exactly these discs, without a second label fee. From day {PURCHASE_DAY}, their replacement cost waits under Fees for your decision.</p>}
      <details className="st-more">
        <summary>The member needs another return label</summary>
        <ActionForm action={newLabelAction} values={values} button="Label is sent" row>
          <TextField label="Number of the new label" hint="Make it at USPS and email it to the member. No fee is charged for it." name="tracking" className="st-code" autoComplete="off" spellCheck={false} maxLength={60} required />
        </ActionForm>
      </details>
    </Panel>
  );
}

/** What this box ships without, read from the log, so it is still here when the disc has left the list. */
function LeftOut({ box }: { box: BoxDetail }) {
  return box.history.filter((entry) => entry.action === "box.disc_left_out").map(({ id, data }) => (
    <p key={id} className="st-dim">Ships without {String(data.disc ?? "a disc")}: {String(data.note ?? "")}. It is back at the top of the member&apos;s queue, and the member got an email.</p>
  ));
}

const Tracking = ({ number }: { number: string }) => <a className="st-link st-code" href={trackingUrl(number)} target="_blank" rel="noopener noreferrer">{number}<span className="sr-only"> at USPS, opens in a new tab</span></a>;

const Paused = () => <Notice tone="warn" title="Shipping to this member is paused">Another box is past its return date. This one waits until USPS scans that return, unless you write a reason.</Notice>;

function Disc({ item, box }: { item: BoxItem; box: BoxDetail }) {
  const away = AWAY.includes(box.status) && !item.settled;
  const reported = box.issues[item.id];
  const spares = item.discId ? (box.spares[item.discId] ?? 0) : 0;
  const toPack = box.status === "ready" && item.kind === "order" && !item.packed;
  const broken = !item.settled && !away && item.copyStatus !== "reserved";
  const canMiss = toPack && !broken && item.code !== null;
  return (
    <li>
      <span><strong>{item.name}</strong> <span className="st-dim">{FORMAT_LABEL[item.format]}{item.slot ? `, order ${item.slot}` : ", free replacement"}</span></span>
      <span className="st-code">{item.code ?? "No copy"}</span>
      <span>
        {item.settled ? <Status tone={item.condition === "ok" ? "good" : "warn"}>{CONDITION[item.condition ?? "ok"] ?? item.condition}</Status>
          : away ? (box.returns.partlyBack ? <Status tone="warn">Missing from the return</Status> : <Status>With the member</Status>)
          : broken ? <Status tone="bad">{`This copy is ${item.copyStatus ?? "missing"}${spares ? ". Scan another one" : ""}`}</Status>
          : item.packed ? <Status tone="good">In the box</Status> : <Status tone="warn">On the shelf</Status>}
        {canMiss ? <span className="st-dim st-num"> {spares ? `${spares} more` : "No other copy"}</span> : null}
        {reported !== undefined ? <span className="st-dim"> Reported as damaged{reported ? `: ${reported}` : ""}</span> : null}
      </span>
      {away || canMiss ? null : <span className="st-dim st-num">{item.settled || item.packed ? "" : spares ? `${spares} more on the shelf` : "No other copy"}</span>}
      {canMiss ? (
        <ActionForm action={copyMissingAction} values={{ boxId: box.id, lineId: item.id, code: item.code! }} button="This copy is missing" look="quiet" confirm={`This marks ${item.code} as lost. ${spares ? "Another copy takes its place." : "No other copy is on the shelf."}`} />
      ) : null}
      {toPack && broken && !spares ? (
        box.items.filter((one) => one.slot === item.slot).length > 1 ? (
          <details className="st-more">
            <summary>Ship without this disc</summary>
            <ActionForm action={shipWithoutAction} values={{ boxId: box.id, lineId: item.id }} button="Ship without it" row confirm="The disc goes to the top of the member's queue, and the member gets an email. Nothing is charged.">
              <TextField label="Why?" hint="The member reads this." name="reason" autoComplete="off" maxLength={300} required />
            </ActionForm>
          </details>
        ) : <span className="st-dim">The only disc of this order. Add a copy under Titles and stock, or cancel the order.</span>
      ) : null}
      {away ? (
        <details className="st-more">
          <summary>Damaged or lost</summary>
          <div className="st-stack">
            {item.kind === "order" && reported === undefined ? (
              <ActionForm action={reportIssueAction} values={{ boxId: box.id, lineId: item.id }} button="Report damage" row>
                <TextField label="What did the member write?" name="note" autoComplete="off" maxLength={500} />
              </ActionForm>
            ) : null}
            {item.code ? <ActionForm action={markLostAction} values={{ code: item.code }} button="Mark as lost" look="danger" confirm="Lost in the mail costs the member nothing. The copy leaves the stock." /> : null}
          </div>
        </details>
      ) : null}
    </li>
  );
}

function Corrections({ box }: { box: BoxDetail }) {
  if (!box.trackingNumber || box.status === "closed") return null;
  return (
    <details className="st-more">
      <summary>Correct the tracking number</summary>
      <ActionForm action={correctTrackingAction} values={{ boxId: box.id }} button="Save">
        <TextField label="USPS tracking number" name="tracking" defaultValue={box.trackingNumber} autoComplete="off" spellCheck={false} maxLength={60} required />
      </ActionForm>
    </details>
  );
}

/** Only before the box ships. The answer stays here when one order remains. */
function Cancel({ box }: { box: BoxDetail }) {
  if (box.status !== "open" && box.status !== "ready" && box.status !== "packed") return null;
  const two = box.orders.length > 1;
  return (
    <details className="st-more">
      <summary>{two ? "Cancel an order or the box" : "Cancel this order"}</summary>
      <ActionForm action={cancelAction} values={{ boxId: box.id }} button="Cancel it" look="danger" confirm="The discs go back to the shelf and to the top of the member's queue. The member gets no email, so tell them. This cannot be undone.">
        {two ? (
          <fieldset className="st-stack">
            <legend>What is cancelled?</legend>
            {box.orders.map((order) => <Choice key={order.id} type="radio" name="order" value={order.id} label={`Order ${order.slot}`} required />)}
            <Choice type="radio" name="order" value="" label="Both orders" required />
          </fieldset>
        ) : null}
        <TextField label="Why?" name="reason" placeholder="Asked by email on January 12" autoComplete="off" maxLength={300} required />
      </ActionForm>
    </details>
  );
}

/** What is left to do by hand, read from the log, so it is still here after the page was closed. */
function Cancelled({ box }: { box: BoxDetail }) {
  const data = box.history.find((entry) => entry.action === "box.cancelled")?.data ?? {};
  const codes = Array.isArray(data.codes) ? data.codes.filter((code) => typeof code === "string") : [];
  return (
    <Notice tone="good" title="This box is cancelled">
      The titles are back at the top of the member's queue.
      {codes.length ? <> These discs belong back on the shelf: {codes.map((code, i) => <Fragment key={code}>{i ? ", " : ""}<span className="st-code">{code}</span></Fragment>)}.</> : null}
      {typeof data.paidCents === "number" ? ` ${paidNote(data.paidCents)}` : null}
    </Notice>
  );
}
