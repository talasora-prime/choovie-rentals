import { ButtonLink, Notice } from "@/components/ui";
import type { UnpaidMonth } from "@/lib/account/renewal";
import { dollars } from "@/lib/plans";
import { ActionDialog } from "./ActionDialog";
import type { FormAction } from "./form-state";
import { longDay } from "./format";

/** The monthly payment was refused. Everything else waits for this, so it stands above the page. */
export function UnpaidMonthNotice({ unpaid, pay }: { unpaid: UnpaidMonth; pay: FormAction }) {
  const amount = dollars(unpaid.amountCents);
  return (
    <Notice
      tone="bad"
      title="Your last monthly payment didn't go through"
      action={
        <div className="acc-buttons">
          <ActionDialog label="Pay now" look="primary" title={`Pay ${amount}?`} action={pay} confirm={`Pay ${amount}`}>
            <p>This pays your month of {unpaid.planName} from {longDay(unpaid.since)}. We charge your default card now.</p>
          </ActionDialog>
          <ButtonLink href="/my-account/payment-methods/add" look="quiet">Use another card</ButtonLink>
        </div>
      }
    >
      {amount} for {unpaid.planName}, due {longDay(unpaid.since)}. You can place orders again once it&apos;s paid.
    </Notice>
  );
}
