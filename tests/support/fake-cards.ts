import { setCardGateway, type CardAnswer, type CardGateway, type Charge } from "../../src/lib/payments";

type Intent = { charge: Charge; paid: boolean; cancelled: boolean; refunded: boolean };
export type CardMood = "ok" | "declined" | "confirm" | "pays, then silence" | "silence" | "no card";

const KEYS = ["STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET"] as const;

/** Stands in for Stripe: remembers each payment and lets a test choose how the card behaves. Never calls the network. */
export class FakeCards implements CardGateway {
  readonly intents = new Map<string, Intent>();
  mood: CardMood = "ok";
  /** Runs before the card is charged. */
  beforePay: (() => Promise<void>) | null = null;

  async open(charge: Charge, cancelledReference: string | null) {
    if (this.mood === "no card") return null;
    const id = `pi_${charge.idempotencyKey}${cancelledReference ? ":again" : ""}`;
    if (!this.intents.has(id)) this.intents.set(id, { charge, paid: false, cancelled: false, refunded: false });
    return id;
  }

  async read(reference: string): Promise<CardAnswer> {
    if (this.mood === "silence") throw new Error("timeout");
    const intent = this.intents.get(reference)!;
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
    return this.read(reference);
  }

  async cancel(reference: string) {
    const intent = this.intents.get(reference)!;
    if (intent.paid) throw new Error("Already paid.");
    intent.cancelled = true;
  }

  async refund(reference: string) {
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

/** Every test file calls this first: no keys, so the preview gateway, whatever the developer's .env says. */
export function usePreviewGateway(): void {
  for (const key of KEYS) delete process.env[key];
  setCardGateway(null);
}

export function useFakeCards(): FakeCards {
  const cards = new FakeCards();
  process.env.STRIPE_SECRET_KEY = "sk_test_notarealkey0000";
  setCardGateway(cards);
  return cards;
}
