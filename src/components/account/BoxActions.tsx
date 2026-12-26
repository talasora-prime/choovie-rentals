import { ButtonLink } from "@/components/ui";
import type { BoxView } from "@/lib/rentals/state";
import { ActionDialog } from "./ActionDialog";
import { boxDiscs } from "./box-words";
import { DamageDialog } from "./DamageDialog";
import type { FormAction } from "./form-state";
import { trackingUrl } from "./format";

export type BoxActionSet = { report: FormAction; shipSingle: FormAction };

/** Order 1 is in, order 2 is not. */
export const waitsForOrder2 = (box: BoxView) => box.status === "open" && box.orders.length === 1 && box.ordersNeeded > 1;
const canShipSingle = (box: BoxView) => waitsForOrder2(box) && !box.singleRequestedAt;

/** What the member can do with this box now. Nothing to do: nothing shown. */
export function BoxActions({ box, reported, actions, report = true }: { box: BoxView; reported: ReadonlySet<string>; actions: BoxActionSet; /** Off where only the next step counts. */ report?: boolean }) {
  const discs = report && ["delivered", "returning"].includes(box.status) ? boxDiscs(box).filter((disc) => !reported.has(disc.lineId) && !disc.checkedInAt) : [];
  const track = box.returnScannedAt ? box.returnTrackingNumber : box.status === "shipped" ? box.trackingNumber : null;
  return (
    <>
      {track ? (
        <ButtonLink href={trackingUrl(track)} size="sm">Track with USPS</ButtonLink>
      ) : null}
      {canShipSingle(box) ? (
        <ActionDialog
          label="Ask us to ship order 1 alone"
          size="sm"
          look="quiet"
          title="Ship order 1 without order 2?"
          action={actions.shipSingle}
          values={{ boxId: box.id }}
          confirm="Ask to ship order 1"
        >
          <p>We look at your request and email you. Nothing ships before that.</p>
          <p>If we ship it, this box travels with order 1 only. Order 2 then goes into your next box, which opens when this one is back and checked in.</p>
        </ActionDialog>
      ) : null}
      {discs.length > 0 ? <DamageDialog discs={discs.map(({ lineId, name, format }) => ({ lineId, name, format }))} action={actions.report} /> : null}
    </>
  );
}
