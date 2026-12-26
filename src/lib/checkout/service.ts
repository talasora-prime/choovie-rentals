// Place the order that is in the cart. The browser sends an address and a choice; discs, prices and limits come from here.
import { and, eq } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { rentalOrders } from "@/db/schema";
import { parseAddress, saveAddress, type AddressErrors, type AddressInput } from "@/lib/account/addresses";
import type { SessionMember } from "@/lib/account/member";
import { readCart } from "@/lib/cart/service";
import { clearCatalogCache } from "@/lib/catalog/cache";
import { payFor, type Refused } from "@/lib/payments";
import { refuseTypedCard, tryToKeepCard } from "@/lib/payments/cards";
import { isUuid } from "@/lib/queue/discs";
import { lockMember } from "@/lib/rentals/lock";
import { placeOrderInBox, PlacementError, type PlacementCode } from "@/lib/rentals/placement";
import { loadBoxes, readRentalState, type BoxView, type RentalState } from "@/lib/rentals/state";
import { cleanText } from "@/lib/text";
import { NOTES_LIMIT, PRIORITY_SHIPPING_CENTS, SHIPPING, type PostalAddress, type ShippingService } from "./types";

export type CheckoutInput = {
  /** Made when the page opened. The same key never places a second order. */
  key: string;
  /** The discs the member saw on the page. */
  discIds: string[];
  service: string;
  /** What the page said it costs today. Never more than this is charged. */
  shownCents: number;
  shipping: unknown;
  /** Null when it is the same as the delivery address. */
  billing: unknown;
  notes: string;
  termsAccepted: boolean;
  /** A card typed in for Priority Mail. */
  cardToken?: string | null;
};

export type CheckoutErrors = { shipping?: AddressErrors; billing?: AddressErrors; notes?: string; terms?: string };
export type CheckoutResult =
  | { ok: true; orderId: string }
  | { ok: false; error: string; errors?: CheckoutErrors; code?: PlacementCode | "cart_changed" | Refused["reason"]; discIds?: string[]; clientSecret?: string };

/** Priority Mail is paid once per box, so the second order may get it for nothing. */
export function priorityCents(state: Pick<RentalState, "next" | "live">): number {
  const next = state.next;
  const box = next.ok ? state.live.find((one) => one.id === next.joinBoxId) : null;
  return box?.service === "priority" ? 0 : PRIORITY_SHIPPING_CENTS;
}

export async function placeOrder(member: Pick<SessionMember, "id" | "email">, input: CheckoutInput): Promise<CheckoutResult> {
  if (!isUuid(input.key)) return { ok: false, error: "Reload this page and try again." };
  const placed = await findOrder(member.id, input.key);
  if (placed) return { ok: true, orderId: placed };
  const checked = check(input);
  if ("errors" in checked) return { ok: false, error: "Check the marked fields.", errors: checked.errors };
  const { service, shipping, billing } = checked;

  const place = async (tx: Tx, expectedCents: number): Promise<string> => {
    await lockMember(tx, member.id);
    const earlier = await findOrder(member.id, input.key, tx);
    if (earlier) return earlier;
    await checkCart(tx, member.id, input.discIds);
    const order = await placeOrderInBox(tx, {
      memberId: member.id,
      idempotencyKey: input.key,
      discIds: input.discIds,
      service,
      billing: { ...snapshot(billing, member.email), ...(cleanText(input.notes) ? { orderNotes: cleanText(input.notes) } : {}) },
      delivery: snapshot(shipping, member.email),
    });
    if (order.shippingCents !== expectedCents) throw new CartChanged(PRICE_CHANGED);
    await saveAddress(member.id, shipping, tx);
    await saveAddress(member.id, { ...billing, kind: "billing" }, tx);
    return order.orderId;
  };

  try {
    const cents = service === "priority" ? priorityCents(await readRentalState(member.id)) : 0;
    if (cents > 0 && !(input.shownCents >= cents)) throw new CartChanged(PRICE_CHANGED);
    if (cents === 0) return { ok: true, orderId: await db().transaction((tx) => place(tx, 0)) };
    const token = input.cardToken ?? null;
    const refused = token === null ? null : await refuseTypedCard(member.id, token);
    if (refused) return { ok: false, error: refused, code: "declined" };
    const paid = await payFor(
      { memberId: member.id, purpose: "shipping", amountCents: cents, description: `${SHIPPING.priority.name} for your box`, idempotencyKey: `shipping:${member.id}:${input.key}` },
      (tx) => place(tx, cents),
      { present: true, token },
    );
    if (!paid.ok) return { ok: false, error: paid.error, code: paid.reason, ...(paid.clientSecret ? { clientSecret: paid.clientSecret } : {}) };
    await tryToKeepCard(member.id, paid.reference);
    const orderId = paid.value ?? (await findOrder(member.id, input.key));
    // Staff cancelled the order this key paid for. A new one needs a new key.
    return orderId ? { ok: true, orderId } : { ok: false, error: "Reload this page and try again." };
  } catch (error) {
    if (error instanceof PlacementError) return { ok: false, error: error.message, code: error.code, discIds: error.discIds };
    if (error instanceof CartChanged) return { ok: false, error: error.message, code: "cart_changed" };
    throw error;
  } finally {
    // The order may have taken the last copy of a disc.
    clearCatalogCache();
  }
}

class CartChanged extends Error {}
const PRICE_CHANGED = "The price of Priority Mail for this box just changed. Check it and place the order again.";

/** The cart may have changed in another tab. The member gets what they saw, or a question. */
async function checkCart(tx: Tx, memberId: string, seen: string[]): Promise<void> {
  const cart = (await readCart(memberId, tx)).map((disc) => disc.discId);
  if ([...cart].sort().join() !== [...seen].sort().join()) throw new CartChanged("Your order changed in the meantime. Check the discs and place it again.");
}

function check(input: CheckoutInput): { service: ShippingService; shipping: AddressInput; billing: AddressInput } | { errors: CheckoutErrors } {
  const shipping = parseAddress({ ...(input.shipping as object), kind: "shipping" });
  const billing = input.billing === null ? shipping : parseAddress({ ...(input.billing as object), kind: "billing" });
  const errors: CheckoutErrors = {};
  if (!shipping.ok) errors.shipping = shipping.errors;
  if (input.billing !== null && !billing.ok) errors.billing = billing.errors;
  if (input.notes.length > NOTES_LIMIT) errors.notes = `Use at most ${NOTES_LIMIT} characters.`;
  if (!input.termsAccepted) errors.terms = "Accept the terms to place your order.";
  if (!shipping.ok || !billing.ok || Object.keys(errors).length > 0) return { errors };
  return { service: input.service === "priority" ? "priority" : "ground", shipping: shipping.value, billing: billing.value };
}

function snapshot(address: AddressInput, email: string): PostalAddress {
  const { kind: _kind, ...rest } = address;
  return { ...rest, email };
}

async function findOrder(memberId: string, key: string, reader: Pick<Tx, "select"> = db()): Promise<string | null> {
  const [row] = await reader.select({ id: rentalOrders.id }).from(rentalOrders).where(and(eq(rentalOrders.memberId, memberId), eq(rentalOrders.idempotencyKey, key))).limit(1);
  return row?.id ?? null;
}

export type PlacedOrderView = { id: string; slot: 1 | 2; service: ShippingService; shippingCents: number; delivery: PostalAddress; box: BoxView };

/** For the page after "Place order". Null for somebody else's order and for a cancelled one. */
export async function readPlacedOrder(memberId: string, orderId: string): Promise<PlacedOrderView | null> {
  if (!isUuid(orderId)) return null;
  const [row] = await db().select().from(rentalOrders).where(and(eq(rentalOrders.id, orderId), eq(rentalOrders.memberId, memberId), eq(rentalOrders.status, "placed"))).limit(1);
  const [box] = row?.boxId ? await loadBoxes([row.boxId]) : [];
  if (!row || !box) return null;
  return { id: row.id, slot: row.slot === 2 ? 2 : 1, service: row.shippingMethod === "priority" ? "priority" : "ground", shippingCents: row.shippingCents, delivery: row.delivery as PostalAddress, box };
}
