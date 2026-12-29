import { eq } from "drizzle-orm";
import { db } from "../../src/db";
import { users } from "../../src/db/schema";
import { setCardGateway, type CardAnswer, type CardGateway, type Charge, type StripeCard } from "../../src/lib/payments";

type Intent = { charge: Charge; paid: boolean; cancelled: boolean; refunded: boolean; /** The bank waits for the member. */ waiting?: boolean; /** The card typed in for it. */ token?: string };
export type CardMood = "ok" | "declined" | "confirm" | "pays, then silence" | "silence" | "unreachable" | "no card";

const KEYS = ["STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET"] as const;

/** What Stripe has after a member typed a card: a customer, and the card on it. */
export const makeCustomer = (memberId: string) => db().update(users).set({ stripeCustomerId: `cus_${memberId}` }).where(eq(users.id, memberId));
export const typedCard = (memberId: string, token: string): StripeCard => ({ method: `pm_${token}`, customer: `cus_${memberId}`, brand: "visa", last4: "3155", expMonth: 12, expYear: 2034 });

/** Stands in for Stripe: remembers each payment and lets a test choose how the card behaves. Never calls the network. */
export class FakeCards implements CardGateway {
  readonly intents = new Map<string, Intent>();
  /** Stripe takes a token once. */
  readonly used = new Set<string>();
  mood: CardMood = "ok";
  /** Runs before the card is charged. */
  beforePay: (() => Promise<void>) | null = null;
  /** Runs when somebody has just looked at a payment. */
  afterRead: (() => Promise<void>) | null = null;
  refunds = 0;

  /** Like Stripe: the same key brings back the same payment, also a refunded one. Only a closed one before it makes a new key. */
  async open(charge: Charge, closed: string | null, newCard: boolean) {
    if (newCard) await makeCustomer(charge.memberId);
    else if (this.mood === "no card") return null;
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
    if (intent.waiting && !intent.cancelled) return { state: "confirm", clientSecret: `${reference}_secret` };
    return { state: intent.cancelled ? "cancelled" : "unpaid" };
  }

  async pay(reference: string, _charge: Charge, { token }: { token: string | null }): Promise<CardAnswer> {
    await this.beforePay?.();
    const intent = this.intents.get(reference)!;
    if (intent.paid || intent.cancelled) throw new Error("This payment is closed.");
    if (this.mood === "silence") throw new Error("timeout");
    if (token) {
      if (this.used.has(token)) return { state: "declined", error: "Your card details didn't reach us. Enter your card again." };
      this.used.add(token);
      intent.token = token;
    }
    intent.waiting = this.mood === "confirm";
    if (this.mood === "declined") return { state: "declined", error: "Your card was declined. Check the details or use another card." };
    if (this.mood === "confirm") return { state: "confirm", clientSecret: `${reference}_secret` };
    intent.paid = true;
    if (this.mood === "pays, then silence") throw new Error("timeout");
    return this.look(reference);
  }

  /** Only a card that was typed in, and only when it paid. `keeping` lets a test break this step. */
  keeping: "ok" | "no answer" = "ok";
  async usedCard(reference: string) {
    if (this.keeping === "no answer") throw new Error("timeout");
    const intent = this.intents.get(reference)!;
    return intent.paid && intent.token ? typedCard(intent.charge.memberId, intent.token) : null;
  }

  async cancel(reference: string) {
    const intent = this.intents.get(reference)!;
    if (intent.paid) throw new Error("Already paid.");
    intent.cancelled = true;
  }

  /** Stripe refunds, and the answer gets lost on the way. */
  refundAnswer: "ok" | "lost" = "ok";
  readonly back = new Map<string, number>();
  async refund(reference: string, part?: { amountCents: number; before: number }) {
    if (this.mood === "silence" || this.mood === "unreachable") throw new Error("timeout");
    const { charge } = this.intents.get(reference)!;
    const [before, all] = [this.back.get(reference) ?? 0, charge.amountCents];
    if (part && before === part.before) this.back.set(reference, before + part.amountCents);
    if (!part) this.back.set(reference, all);
    this.refunds += 1;
    if (this.back.get(reference) === all) this.intents.get(reference)!.refunded = true;
    if (this.refundAnswer === "lost") throw new Error("socket hang up");
  }
  async refunded(reference: string) {
    if (this.mood === "silence" || this.mood === "unreachable") throw new Error("timeout");
    return this.back.get(reference) ?? 0;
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
