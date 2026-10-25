import type { CheckoutPayment, PostalAddress, RentalOrder } from "@/lib/checkout/types";
import { PostgresRentalStore } from "./postgres-store";
import type { CartLine } from "./types";
import { isCanonicalFormat } from "./types";

export interface RentalStore {
  listLines(memberId: string): Promise<CartLine[]>;
  saveLine(line: CartLine): Promise<CartLine>;
  removeLine(memberId: string, lineId: string): Promise<boolean>;
  clearLines(memberId: string, lineIds?: string[]): Promise<void>;
  findOrder(memberId: string, idempotencyKey: string): Promise<RentalOrder | null>;
  findOrderById(memberId: string, orderId: string): Promise<RentalOrder | null>;
  findOrderByPaymentIntent(memberId: string, paymentIntentId: string): Promise<RentalOrder | null>;
  saveOrder(order: RentalOrder): Promise<RentalOrder>;
  /** Saves the order and removes only its line ids. Null means those discs were no longer all in the cart and nothing was saved. */
  commitPlacedOrder(order: RentalOrder): Promise<RentalOrder | null>;
  findOrderedLineIds(memberId: string, lineIds: string[]): Promise<string[]>;
  listPayments(memberId: string): Promise<CheckoutPayment[]>;
  findPayment(memberId: string, idempotencyKey: string): Promise<CheckoutPayment | null>;
  findPaymentByIntent(paymentIntentId: string): Promise<CheckoutPayment | null>;
  savePayment(payment: CheckoutPayment): Promise<CheckoutPayment>;
  updatePaymentAddresses(memberId: string, idempotencyKey: string, billing: PostalAddress, delivery: PostalAddress): Promise<CheckoutPayment | null>;
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

/** In-memory double for tests. The running app uses PostgresRentalStore. */
export class MemoryRentalStore implements RentalStore {
  private lines: CartLine[] = [];
  private orders: RentalOrder[] = [];
  private payments: CheckoutPayment[] = [];

  async listLines(memberId: string): Promise<CartLine[]> {
    return this.lines.filter((line) => line.memberId === memberId).map(copy);
  }

  async saveLine(line: CartLine): Promise<CartLine> {
    if (!isCanonicalFormat(line.format) || line.priceCents !== 0) {
      throw new Error("A cart line must use a canonical format and a zero price.");
    }
    const existing = this.lines.find(
      (item) => item.memberId === line.memberId && item.slug === line.slug && item.format === line.format,
    );
    if (existing) return copy(existing);
    const stored = copy(line);
    this.lines.push(stored);
    return copy(stored);
  }

  async removeLine(memberId: string, lineId: string): Promise<boolean> {
    const next = this.lines.filter((line) => !(line.memberId === memberId && line.id === lineId));
    const removed = next.length !== this.lines.length;
    this.lines = next;
    return removed;
  }

  async clearLines(memberId: string, lineIds?: string[]): Promise<void> {
    this.lines = this.lines.filter((line) => {
      if (line.memberId !== memberId) return true;
      if (!lineIds) return false;
      return !lineIds.includes(line.id);
    });
  }

  async findOrder(memberId: string, idempotencyKey: string): Promise<RentalOrder | null> {
    const found = this.orders.find((order) => order.memberId === memberId && order.idempotencyKey === idempotencyKey);
    return found ? copy(found) : null;
  }

  async findOrderById(memberId: string, orderId: string): Promise<RentalOrder | null> {
    const found = this.orders.find((order) => order.memberId === memberId && order.id === orderId);
    return found ? copy(found) : null;
  }

  async findOrderByPaymentIntent(memberId: string, paymentIntentId: string): Promise<RentalOrder | null> {
    const found = this.orders.find((order) => order.memberId === memberId && order.stripePaymentIntentId === paymentIntentId);
    return found ? copy(found) : null;
  }

  async saveOrder(order: RentalOrder): Promise<RentalOrder> {
    const existing = this.orders.find(
      (item) => item.memberId === order.memberId && item.idempotencyKey === order.idempotencyKey,
    );
    if (existing) return copy(existing);
    const samePayment = order.stripePaymentIntentId
      ? this.orders.find((item) => item.stripePaymentIntentId === order.stripePaymentIntentId)
      : undefined;
    if (samePayment) {
      if (samePayment.memberId !== order.memberId) throw new Error("That payment belongs to another member.");
      return copy(samePayment);
    }
    const stored = copy(order);
    this.orders.push(stored);
    return copy(stored);
  }

  async commitPlacedOrder(order: RentalOrder): Promise<RentalOrder | null> {
    const existing = this.orders.find((item) => item.memberId === order.memberId && item.idempotencyKey === order.idempotencyKey);
    if (existing) return copy(existing);
    const samePayment = order.stripePaymentIntentId
      ? this.orders.find((item) => item.stripePaymentIntentId === order.stripePaymentIntentId)
      : undefined;
    if (samePayment) return copy(samePayment);
    const ids = new Set(order.lines.map((line) => line.id));
    if (ids.size === 0) return null;
    const owned = this.lines.filter((line) => line.memberId === order.memberId && ids.has(line.id));
    if (owned.length !== ids.size) return null;
    this.lines = this.lines.filter((line) => !(line.memberId === order.memberId && ids.has(line.id)));
    const stored = copy(order);
    this.orders.push(stored);
    return copy(stored);
  }

  async findOrderedLineIds(memberId: string, lineIds: string[]): Promise<string[]> {
    const wanted = new Set(lineIds);
    const found = new Set<string>();
    for (const order of this.orders) {
      if (order.memberId !== memberId) continue;
      for (const line of order.lines) {
        if (wanted.has(line.id)) found.add(line.id);
      }
    }
    return [...found];
  }

  async listPayments(memberId: string): Promise<CheckoutPayment[]> {
    return this.payments
      .filter((payment) => payment.memberId === memberId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(copy);
  }

  async findPayment(memberId: string, idempotencyKey: string): Promise<CheckoutPayment | null> {
    const found = this.payments.find((payment) => payment.memberId === memberId && payment.idempotencyKey === idempotencyKey);
    return found ? copy(found) : null;
  }

  async findPaymentByIntent(paymentIntentId: string): Promise<CheckoutPayment | null> {
    const found = this.payments.find((payment) => payment.paymentIntentId === paymentIntentId);
    return found ? copy(found) : null;
  }

  async savePayment(payment: CheckoutPayment): Promise<CheckoutPayment> {
    const existing = this.payments.find(
      (item) => item.memberId === payment.memberId && item.idempotencyKey === payment.idempotencyKey,
    );
    if (existing) return copy(existing);
    const sameIntent = this.payments.find((item) => item.paymentIntentId === payment.paymentIntentId);
    if (sameIntent) return copy(sameIntent);
    const stored = copy(payment);
    this.payments.push(stored);
    return copy(stored);
  }

  async updatePaymentAddresses(
    memberId: string,
    idempotencyKey: string,
    billing: PostalAddress,
    delivery: PostalAddress,
  ): Promise<CheckoutPayment | null> {
    const existing = this.payments.find((payment) => payment.memberId === memberId && payment.idempotencyKey === idempotencyKey);
    if (!existing) return null;
    existing.billing = copy(billing);
    existing.delivery = copy(delivery);
    return copy(existing);
  }
}

let testStore: RentalStore | null = null;
let postgresStore: RentalStore | null = null;

export function setRentalStoreForTests(store: RentalStore | null): void {
  testStore = store;
}

export function isTestRentalStore(): boolean {
  return testStore !== null;
}

export function getRentalStore(): RentalStore {
  if (testStore) return testStore;
  if (process.env.NODE_ENV === "test") {
    throw new Error("Tests must call setRentalStoreForTests before using the cart.");
  }
  postgresStore ??= new PostgresRentalStore();
  return postgresStore;
}
