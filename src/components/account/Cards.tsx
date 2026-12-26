import { Notice } from "@/components/ui";
import type { PaymentMethodRecord } from "@/lib/account/payment-methods";
import { ActionDialog } from "./ActionDialog";
import type { FormAction } from "./form-state";

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", diners: "Diners Club", jcb: "JCB", unionpay: "UnionPay" };
export const cardName = (card: Pick<PaymentMethodRecord, "brand" | "last4">) => `${BRANDS[card.brand.toLowerCase()] ?? "Card"} ending in ${card.last4}`;

/** A card works until the last day of its month. */
export const isExpired = (card: Pick<PaymentMethodRecord, "expMonth" | "expYear">, today: Date) => card.expYear * 12 + card.expMonth < today.getFullYear() * 12 + today.getMonth() + 1;
const expiry = (card: PaymentMethodRecord) => `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`;

export function CardList({ cards, today, makeDefault, remove }: { cards: PaymentMethodRecord[]; today: Date; makeDefault: FormAction; remove: FormAction }) {
  const main = cards.find((card) => card.isDefault);
  return (
    <>
      {main && isExpired(main, today) ? <Notice tone="warn" title="Your default card has expired">Add a new card so your next payment goes through.</Notice> : null}
      <ul className="acc-options">
        {cards.map((card) => (
          <li key={card.id}>
            <div>
              <h3>{cardName(card)}</h3>
              <p>{isExpired(card, today) ? <span data-tone="warn">Expired {expiry(card)}</span> : `Expires ${expiry(card)}`}{card.isDefault ? ". Used for your payments." : ""}</p>
            </div>
            <div className="acc-buttons">
              {card.isDefault ? null : (
                <ActionDialog label="Make default" size="sm" title={`Use the ${cardName(card)}?`} action={makeDefault} values={{ id: card.id }} confirm="Make default">
                  <p>Your plan payments and any fees go to this card from now on. Nothing is charged today.</p>
                </ActionDialog>
              )}
              <ActionDialog label="Remove" look="quiet" size="sm" title={`Remove the ${cardName(card)}?`} action={remove} values={{ id: card.id }} confirm="Remove card" confirmLook="danger" close="Keep it">
                <p>We forget this card. You can add it again later.</p>
              </ActionDialog>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
