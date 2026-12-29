// A Stripe that behaves like Stripe: a payment intent is paid at most once, and it remembers. Only the line to it is bad.
import { makeCustomer, typedCard } from "../support/fake-cards";
import { setCardGateway, type CardAnswer, type CardGateway } from "../../src/lib/payments";

export const FAKE_KEY = `sk_test_${"x".repeat(24)}`; // not a real key
type Intent = { id: string; key: string; memberId: string; cents: number; details: Record<string, string>; state: "unpaid" | "paid" | "cancelled" | "confirm"; refunded: boolean; token?: string };

export function stripeStandIn() {
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = FAKE_KEY;
  const intents = new Map<string, Intent>();
  const byKey = new Map<string, string>();
  const stand = {
    intents,
    /** ok, declined, the bank asks, Stripe takes the money but the answer is lost, or nothing gets through. */
    mode: "ok" as "ok" | "declined" | "confirm" | "answer lost" | "unreachable",
    /** Runs while a payment is under way, to put another request in between. */
    during: null as null | ((intent: Intent) => Promise<void>),
    all: () => [...intents.values()],
    keptCents: () => [...intents.values()].filter((one) => one.state === "paid" && !one.refunded).reduce((sum, one) => sum + one.cents, 0),
    /** The member confirms at the bank, in the browser. */
    confirm(id: string) { const one = intents.get(id)!; if (one.state === "confirm") one.state = "paid"; },
  };
  const wire = () => { if (stand.mode === "unreachable") throw new Error("connect ETIMEDOUT"); };
  const answer = (one: Intent): CardAnswer =>
    one.state === "paid" ? { state: "paid", amountCents: one.cents, details: one.details } : one.state === "confirm" ? { state: "confirm", clientSecret: `${one.id}_secret` } : { state: one.state };
  const gateway: CardGateway = {
    async open(charge, cancelled, newCard) {
      wire();
      if (newCard) await makeCustomer(charge.memberId);
      const key = [charge.idempotencyKey, cancelled].join("|");
      const id = byKey.get(key) ?? `pi_${intents.size + 1}`;
      byKey.set(key, id);
      if (!intents.has(id)) intents.set(id, { id, key: charge.idempotencyKey, memberId: charge.memberId, cents: charge.amountCents, details: { ...charge.details }, state: "unpaid", refunded: false });
      return id;
    },
    async read(id) { wire(); return answer(intents.get(id)!); },
    async pay(id, _charge, { token }) {
      wire();
      const one = intents.get(id)!;
      if (token && (one.state === "unpaid" || one.state === "confirm")) one.token = token;
      if (stand.during) await stand.during(one);
      if (one.state === "paid" || one.state === "cancelled") return answer(one);
      if (stand.mode === "declined") one.state = "unpaid";
      if (stand.mode === "declined") return { state: "declined", error: "Your card was declined." };
      one.state = stand.mode === "confirm" ? "confirm" : "paid";
      if (stand.mode === "answer lost") throw new Error("socket hang up");
      return answer(one);
    },
    async usedCard(id) { wire(); const one = intents.get(id)!; return one.state === "paid" && one.token ? typedCard(one.memberId, one.token) : null; },
    async cancel(id) { wire(); const one = intents.get(id)!; if (one.state === "paid") throw new Error("payment_intent_unexpected_state"); one.state = "cancelled"; },
    async refund(id) { wire(); intents.get(id)!.refunded = true; },
    async refunded(id) { wire(); const one = intents.get(id)!; return one.refunded ? one.cents : 0; },
  };
  setCardGateway(gateway);
  return stand;
}
/** Back to the preview gateway. */
export function stripeGone() { setCardGateway(null); delete process.env.STRIPE_SECRET_KEY; process.env.PAYMENTS_MODE = "preview"; }
