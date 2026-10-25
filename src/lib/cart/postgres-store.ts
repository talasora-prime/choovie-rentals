import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { cartLines, checkoutPayments, rentalOrderLines, rentalOrders } from "@/db/schema";
import type { CartLine } from "./types";
import { isCanonicalFormat } from "./types";
import type { CheckoutPayment, PostalAddress, RentalOrder } from "@/lib/checkout/types";
import type { RentalStore } from "./store";

function errorChain(error: unknown): unknown[] {
  const seen = new Set<unknown>();
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

function isUniqueViolation(error: unknown): boolean {
  return errorChain(error).some((item) => (item as { code?: string }).code === "23505");
}

class LinesMissing extends Error {
  readonly selectionLinesMissing = true;
}

function isLinesMissing(error: unknown): boolean {
  return errorChain(error).some((item) => (item as { selectionLinesMissing?: boolean }).selectionLinesMissing === true);
}

function address(value: unknown): PostalAddress {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const text = (key: string) => (typeof source[key] === "string" ? source[key] : "");
  return {
    fullName: text("fullName"),
    email: text("email"),
    line1: text("line1"),
    line2: text("line2"),
    city: text("city"),
    region: text("region"),
    postalCode: text("postalCode"),
    country: text("country"),
    phone: text("phone"),
  };
}

function snapshotNotes(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const notes = (value as { orderNotes?: unknown }).orderNotes;
  return typeof notes === "string" && notes.trim() ? notes.trim() : undefined;
}

function billingSnapshot(billing: PostalAddress, notes?: string) {
  return notes ? { ...billing, orderNotes: notes } : billing;
}

function lineFromRow(row: {
  id: string;
  memberId: string;
  slug: string;
  title: string;
  format: CartLine["format"];
  priceCents: number;
}): CartLine {
  return {
    id: row.id,
    memberId: row.memberId,
    slug: row.slug,
    title: row.title,
    format: row.format,
    priceCents: 0,
  };
}

/** Durable cart and rental orders. File snapshots are not read or assigned to members. */
export class PostgresRentalStore implements RentalStore {
  async listLines(memberId: string): Promise<CartLine[]> {
    const rows = await db().select().from(cartLines).where(eq(cartLines.memberId, memberId));
    return rows.map(lineFromRow);
  }

  async saveLine(line: CartLine): Promise<CartLine> {
    const inserted = await db()
      .insert(cartLines)
      .values({
        id: line.id,
        memberId: line.memberId,
        slug: line.slug,
        title: line.title,
        format: line.format,
        priceCents: 0,
      })
      .onConflictDoNothing({ target: [cartLines.memberId, cartLines.slug, cartLines.format] })
      .returning();
    if (inserted[0]) return lineFromRow(inserted[0]);
    const [existing] = await db()
      .select()
      .from(cartLines)
      .where(and(eq(cartLines.memberId, line.memberId), eq(cartLines.slug, line.slug), eq(cartLines.format, line.format)))
      .limit(1);
    if (!existing) throw new Error("The cart line could not be saved.");
    return lineFromRow(existing);
  }

  async removeLine(memberId: string, lineId: string): Promise<boolean> {
    const removed = await db()
      .delete(cartLines)
      .where(and(eq(cartLines.memberId, memberId), eq(cartLines.id, lineId)))
      .returning({ id: cartLines.id });
    return removed.length > 0;
  }

  async clearLines(memberId: string, lineIds?: string[]): Promise<void> {
    if (lineIds && lineIds.length === 0) return;
    if (!lineIds) {
      await db().delete(cartLines).where(eq(cartLines.memberId, memberId));
      return;
    }
    await db().delete(cartLines).where(and(eq(cartLines.memberId, memberId), inArray(cartLines.id, lineIds)));
  }

  async findOrder(memberId: string, idempotencyKey: string): Promise<RentalOrder | null> {
    const [order] = await db()
      .select()
      .from(rentalOrders)
      .where(and(eq(rentalOrders.memberId, memberId), eq(rentalOrders.idempotencyKey, idempotencyKey)))
      .limit(1);
    if (!order) return null;
    return this.hydrate(order);
  }

  async findOrderById(memberId: string, orderId: string): Promise<RentalOrder | null> {
    const [order] = await db()
      .select()
      .from(rentalOrders)
      .where(and(eq(rentalOrders.memberId, memberId), eq(rentalOrders.id, orderId)))
      .limit(1);
    if (!order) return null;
    return this.hydrate(order);
  }

  async findOrderByPaymentIntent(memberId: string, paymentIntentId: string): Promise<RentalOrder | null> {
    const [order] = await db()
      .select()
      .from(rentalOrders)
      .where(and(eq(rentalOrders.memberId, memberId), eq(rentalOrders.stripePaymentIntentId, paymentIntentId)))
      .limit(1);
    if (!order) return null;
    return this.hydrate(order);
  }

  async saveOrder(order: RentalOrder): Promise<RentalOrder> {
    try {
      return await db().transaction(async (tx) => {
        const [inserted] = await tx
          .insert(rentalOrders)
          .values({
            id: order.id,
            memberId: order.memberId,
            idempotencyKey: order.idempotencyKey,
            shippingMethod: order.shippingMethod,
            shippingCents: order.shippingCents,
            totalCents: order.totalCents,
            stripePaymentIntentId: order.stripePaymentIntentId ?? null,
            status: "placed",
            shipped: false,
            emailSent: false,
            billing: billingSnapshot(order.billing, order.notes),
            delivery: order.delivery,
            createdAt: new Date(order.createdAt),
          })
          .returning({ id: rentalOrders.id });
        if (!inserted) throw new Error("The order could not be saved.");
        if (order.lines.length > 0) {
          await tx.insert(rentalOrderLines).values(
            order.lines.map((line) => ({
              orderId: order.id,
              lineId: line.id,
              slug: line.slug,
              title: line.title,
              format: line.format,
              priceCents: 0,
            })),
          );
        }
        return order;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.findOrder(order.memberId, order.idempotencyKey);
      if (existing) return existing;
      if (order.stripePaymentIntentId) {
        const samePayment = await this.findOrderByPaymentIntent(order.memberId, order.stripePaymentIntentId);
        if (samePayment) return samePayment;
      }
      throw error;
    }
  }

  async commitPlacedOrder(order: RentalOrder): Promise<RentalOrder | null> {
    const ids = order.lines.map((line) => line.id);
    if (ids.length === 0 || new Set(ids).size !== ids.length) return null;
    try {
      const saved = await db().transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: rentalOrders.id })
          .from(rentalOrders)
          .where(and(eq(rentalOrders.memberId, order.memberId), eq(rentalOrders.idempotencyKey, order.idempotencyKey)))
          .limit(1);
        if (existing) return existing.id;
        if (order.stripePaymentIntentId) {
          const [samePayment] = await tx
            .select({ id: rentalOrders.id })
            .from(rentalOrders)
            .where(eq(rentalOrders.stripePaymentIntentId, order.stripePaymentIntentId))
            .limit(1);
          if (samePayment) return samePayment.id;
        }
        const held = await tx
          .select({ id: cartLines.id })
          .from(cartLines)
          .where(and(eq(cartLines.memberId, order.memberId), inArray(cartLines.id, ids)))
          .for("update");
        if (held.length !== ids.length) throw new LinesMissing("The selected discs are no longer all in the cart.");
        await tx.insert(rentalOrders).values({
          id: order.id,
          memberId: order.memberId,
          idempotencyKey: order.idempotencyKey,
          shippingMethod: order.shippingMethod,
          shippingCents: order.shippingCents,
          totalCents: order.totalCents,
          stripePaymentIntentId: order.stripePaymentIntentId ?? null,
          status: "placed",
          shipped: false,
          emailSent: false,
          billing: billingSnapshot(order.billing, order.notes),
          delivery: order.delivery,
          createdAt: new Date(order.createdAt),
        });
        await tx.insert(rentalOrderLines).values(
          order.lines.map((line) => ({
            orderId: order.id,
            lineId: line.id,
            slug: line.slug,
            title: line.title,
            format: line.format,
            priceCents: 0,
          })),
        );
        await tx.delete(cartLines).where(and(eq(cartLines.memberId, order.memberId), inArray(cartLines.id, ids)));
        return order.id;
      });
      if (saved === order.id) return order;
      return (await this.findOrder(order.memberId, order.idempotencyKey)) ?? (order.stripePaymentIntentId ? this.findOrderByPaymentIntent(order.memberId, order.stripePaymentIntentId) : null);
    } catch (error) {
      if (isLinesMissing(error)) return null;
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.findOrder(order.memberId, order.idempotencyKey);
      if (existing) return existing;
      if (order.stripePaymentIntentId) return this.findOrderByPaymentIntent(order.memberId, order.stripePaymentIntentId);
      throw error;
    }
  }

  async findOrderedLineIds(memberId: string, lineIds: string[]): Promise<string[]> {
    if (lineIds.length === 0) return [];
    const rows = await db()
      .select({ lineId: rentalOrderLines.lineId })
      .from(rentalOrderLines)
      .innerJoin(rentalOrders, eq(rentalOrderLines.orderId, rentalOrders.id))
      .where(and(eq(rentalOrders.memberId, memberId), inArray(rentalOrderLines.lineId, lineIds)));
    return rows.map((row) => row.lineId);
  }

  async listPayments(memberId: string): Promise<CheckoutPayment[]> {
    const rows = await db()
      .select()
      .from(checkoutPayments)
      .where(eq(checkoutPayments.memberId, memberId))
      .orderBy(desc(checkoutPayments.createdAt));
    return rows.map((row) => this.paymentFromRow(row));
  }

  async findPayment(memberId: string, idempotencyKey: string): Promise<CheckoutPayment | null> {
    const [row] = await db()
      .select()
      .from(checkoutPayments)
      .where(and(eq(checkoutPayments.memberId, memberId), eq(checkoutPayments.idempotencyKey, idempotencyKey)))
      .limit(1);
    return row ? this.paymentFromRow(row) : null;
  }

  async findPaymentByIntent(paymentIntentId: string): Promise<CheckoutPayment | null> {
    const [row] = await db().select().from(checkoutPayments).where(eq(checkoutPayments.paymentIntentId, paymentIntentId)).limit(1);
    return row ? this.paymentFromRow(row) : null;
  }

  async savePayment(payment: CheckoutPayment): Promise<CheckoutPayment> {
    const inserted = await db()
      .insert(checkoutPayments)
      .values({
        memberId: payment.memberId,
        idempotencyKey: payment.idempotencyKey,
        paymentIntentId: payment.paymentIntentId,
        amountCents: payment.amountCents,
        billing: billingSnapshot(payment.billing, payment.notes),
        delivery: payment.delivery,
        lines: payment.lines,
        createdAt: new Date(payment.createdAt),
      })
      .onConflictDoNothing()
      .returning();
    if (inserted[0]) return this.paymentFromRow(inserted[0]);
    const existing = await this.findPayment(payment.memberId, payment.idempotencyKey);
    if (existing) return existing;
    const sameIntent = await this.findPaymentByIntent(payment.paymentIntentId);
    if (sameIntent) return sameIntent;
    throw new Error("The checkout payment could not be saved.");
  }

  async updatePaymentAddresses(
    memberId: string,
    idempotencyKey: string,
    billing: PostalAddress,
    delivery: PostalAddress,
  ): Promise<CheckoutPayment | null> {
    const existing = await this.findPayment(memberId, idempotencyKey);
    if (!existing) return null;
    const [row] = await db()
      .update(checkoutPayments)
      .set({ billing: billingSnapshot(billing, existing.notes), delivery })
      .where(and(eq(checkoutPayments.memberId, memberId), eq(checkoutPayments.idempotencyKey, idempotencyKey)))
      .returning();
    return row ? this.paymentFromRow(row) : null;
  }

  private paymentFromRow(row: {
    memberId: string;
    idempotencyKey: string;
    paymentIntentId: string;
    amountCents: number;
    billing: unknown;
    delivery: unknown;
    lines: unknown;
    createdAt: Date;
  }): CheckoutPayment {
    const lines = Array.isArray(row.lines)
      ? row.lines.flatMap((line) => {
          if (!line || typeof line !== "object") return [];
          const source = line as Record<string, unknown>;
          const format = source.format;
          if (typeof source.id !== "string" || typeof source.slug !== "string" || typeof source.title !== "string" || typeof format !== "string" || !isCanonicalFormat(format)) {
            return [];
          }
          return [{ id: source.id, memberId: row.memberId, slug: source.slug, title: source.title, format, priceCents: 0 as const }];
        })
      : [];
    return {
      memberId: row.memberId,
      idempotencyKey: row.idempotencyKey,
      paymentIntentId: row.paymentIntentId,
      amountCents: row.amountCents,
      billing: address(row.billing),
      delivery: address(row.delivery),
      notes: snapshotNotes(row.billing),
      lines,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async hydrate(order: {
    id: string;
    memberId: string;
    idempotencyKey: string;
    shippingMethod: string;
    shippingCents: number;
    totalCents: number;
    billing: unknown;
    delivery: unknown;
    createdAt: Date;
  }): Promise<RentalOrder> {
    const lines = await db().select().from(rentalOrderLines).where(eq(rentalOrderLines.orderId, order.id));
    return {
      kind: "rental",
      id: order.id,
      memberId: order.memberId,
      idempotencyKey: order.idempotencyKey,
      lines: lines.map((line) =>
        lineFromRow({
          id: line.lineId,
          memberId: order.memberId,
          slug: line.slug,
          title: line.title,
          format: line.format,
          priceCents: line.priceCents,
        }),
      ),
      shippingMethod: order.shippingMethod === "priority" ? "priority" : "ground",
      shippingCents: order.shippingCents,
      totalCents: order.totalCents,
      status: "placed",
      shipped: false,
      emailSent: false,
      billing: address(order.billing),
      delivery: address(order.delivery),
      notes: snapshotNotes(order.billing),
      createdAt: order.createdAt.toISOString(),
    };
  }
}
