import { setCardGateway, type CardAnswer, type CardGateway, type Charge } from "../../src/lib/payments";

type Intent = { charge: Charge; paid: boolean; cancelled: boolean; refunded: boolean };
export type CardMood = "ok" | "declined" | "confirm" | "pays, then silence" | "silence" | "unreachable" | "no card";

const KEYS = ["STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET"] as const;

/** Stands in for Stripe: remembers each payment and lets a test choose how the card behaves. Never calls the network. */
export class FakeCards implements CardGateway {
  readonly intents = new Map<string, Intent>();
  mood: CardMood = "ok";
  /** Runs before the card is charged. */
  beforePay: (() => Promise<void>) | null = null;
  /** Runs when somebody has just looked at a payment. */
  afterRead: (() => Promise<void>) | null = null;
  refunds = 0;

  /** Like Stripe: the same key brings back the same payment, also a refunded one. Only a closed one before it makes a new key. */
  async open(charge: Charge, closed: string | null) {
    if (this.mood === "no card") return null;
    if (this.mood === "unreachable") throw new Error("connection refused");
    const id = `pi_${[charge.idempotencyKey, closed].filter(Boolean).join(":after:")}`;
    if (!this.intents.has(id)) this.intents.set(id, { charge, paid: false, cancelled: false, refunded: false });
    return id;
  }

  async read(reference: string): Promise<CardAnswer> {
    const answer = this.look(reference);
    await this.afterRead?.();
    return answer;
  }

  private look(reference: string): CardAnswer {
    if (this.mood === "silence" || this.mood === "unreachable") throw new Error("timeout");
    const intent = this.intents.get(reference)!;
    if (intent.refunded) return { state: "refunded" };
    if (intent.paid) return { state: "paid", amountCents: intent.charge.amountCents, details: intent.charge.details ?? {} };
    return { state: intent.cancelled ? "cancelled" : "unpaid" };
  }

  async pay(reference: string): Promise<CardAnswer> {
    await this.beforePay?.();
    const intent = this.intents.get(reference)!;
    if (intent.paid || intent.cancelled) throw new Error("This payment is closed.");
    if (this.mood === "silence") throw new Error("timeout");
    if (this.mood === "declined") return { state: "declined", error: "Your card was declined. Check the details or use another card." };
    if (this.mood === "confirm") return { state: "confirm", clientSecret: `${reference}_secret` };
    intent.paid = true;
    if (this.mood === "pays, then silence") throw new Error("timeout");
    return this.look(reference);
  }

  async cancel(reference: string) {
    const intent = this.intents.get(reference)!;
    if (intent.paid) throw new Error("Already paid.");
    intent.cancelled = true;
  }

  async refund(reference: string) {
    this.refunds += 1;
    this.intents.get(reference)!.refunded = true;
  }

  /** The member confirmed in the bank's window. */
  confirm(reference: string) {
    this.intents.get(reference)!.paid = true;
  }

  /** What members really paid, in cents. */
  get taken(): number[] {
    return [...this.intents.values()].filter((intent) => intent.paid && !intent.refunded).map((intent) => intent.charge.amountCents);
  }
}

/** Every test file calls this first: the preview gateway and no keys, whatever the developer's .env says. */
export function usePreviewGateway(): void {
  for (const key of KEYS) delete process.env[key];
  process.env.PAYMENTS_MODE = "preview";
  setCardGateway(null);
}

export function useFakeCards(): FakeCards {
  const cards = new FakeCards();
  process.env.PAYMENTS_MODE = "stripe";
  process.env.STRIPE_SECRET_KEY = "sk_test_notarealkey0000";
  setCardGateway(cards);
  return cards;
}
