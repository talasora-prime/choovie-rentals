import type { CardAnswer, CardGateway, Charge } from "../../src/lib/payments";

/** What the card company does with the next payment. "lost": it takes the money, but its answer never arrives. */
export type Mood = "pay" | "decline" | "down" | "lost" | "confirm";

/** A card company in memory, with the money it holds. Set it with setCardGateway. */
export class FakeCards implements CardGateway {
  mood: Mood = "pay";
  /** Runs inside the payment, right before the card is charged. */
  beforePay: (() => Promise<void>) | null = null;
  readonly intents = new Map<string, { charge: Charge; state: "unpaid" | "paid" | "cancelled" | "refunded" }>();

  /** Cents we really hold now. */
  get taken(): number {
    return [...this.intents.values()].reduce((sum, one) => sum + (one.state === "paid" ? one.charge.amountCents : 0), 0);
  }
  states = () => [...this.intents.values()].map((one) => one.state);

  async open(charge: Charge, cancelled: string | null): Promise<string> {
    const reference = `pi_${charge.idempotencyKey}${cancelled ? `:${this.intents.size}` : ""}`;
    if (!this.intents.has(reference)) this.intents.set(reference, { charge, state: "unpaid" });
    return reference;
  }

  async read(reference: string): Promise<CardAnswer> {
    if (this.mood === "down") throw new Error("Down for the test.");
    const { charge, state } = this.intents.get(reference)!;
    if (state === "paid") return { state, amountCents: charge.amountCents, details: charge.details ?? {} };
    return { state: state === "unpaid" ? state : "cancelled" };
  }

  async pay(reference: string): Promise<CardAnswer> {
    await this.beforePay?.();
    if (this.mood === "down") throw new Error("Down for the test.");
    if (this.mood === "decline") return { state: "declined", error: "Your card was declined." };
    if (this.mood === "confirm") return { state: "confirm", clientSecret: "for-the-browser" };
    const intent = this.intents.get(reference)!;
    if (intent.state !== "unpaid") throw new Error(`Paid a payment that is ${intent.state}.`);
    intent.state = "paid";
    if (this.mood === "lost") throw new Error("The answer got lost for the test.");
    return { state: "paid", amountCents: intent.charge.amountCents, details: intent.charge.details ?? {} };
  }

  async cancel(reference: string): Promise<void> {
    if (this.mood === "down") throw new Error("Down for the test.");
    const intent = this.intents.get(reference)!;
    if (intent.state !== "unpaid") throw new Error(`Cancelled a payment that is ${intent.state}.`);
    intent.state = "cancelled";
  }

  async refund(reference: string): Promise<void> {
    const intent = this.intents.get(reference)!;
    if (intent.state !== "paid") throw new Error(`Refunded a payment that is ${intent.state}.`);
    intent.state = "refunded";
  }
}
