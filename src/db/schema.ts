// Postgres tables for titles, discs, plans, queues and shipments (the Framework and theme card's data list).
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const titleKind = pgEnum("title_kind", ["movie", "show"]);
export const discFormat = pgEnum("disc_format", ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"]);
export const shipmentStatus = pgEnum("shipment_status", ["queued", "shipped", "returned", "lost"]);
export const subscriptionStatus = pgEnum("subscription_status", ["active", "paused", "cancelled"]);
export const addressKind = pgEnum("address_kind", ["billing", "shipping"]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    // Display name. Not unique and not a login identifier.
    name: text("name"),
    // Login identifier, unique case-insensitively. Not the display name.
    username: text("username").notNull(),
    passwordHash: text("password_hash"),
    stripeCustomerId: text("stripe_customer_id"),
    // Slug from src/lib/plans.ts, preserved from /my-account?plan=. Not a subscription.
    selectedPlanSlug: text("selected_plan_slug"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_username_lower_idx").on(sql`lower(${t.username})`),
    uniqueIndex("users_stripe_customer_id_idx").on(t.stripeCustomerId),
    check(
      "users_selected_plan_slug_check",
      sql`${t.selectedPlanSlug} is null or ${t.selectedPlanSlug} in ('cinematic-gold', 'masterpiece', 'infinite')`,
    ),
  ],
);

export const titles = pgTable("titles", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  kind: titleKind("kind").notNull().default("movie"),
  year: integer("year"),
  synopsis: text("synopsis"),
  rating: text("rating"),
  runtimeMinutes: integer("runtime_minutes"),
  genres: text("genres").array().notNull().default([]),
  releaseDate: timestamp("release_date"),
  comingSoon: boolean("coming_soon").notNull().default(false),
});

export const discs = pgTable("discs", {
  id: uuid("id").primaryKey().defaultRandom(),
  titleId: uuid("title_id")
    .notNull()
    .references(() => titles.id),
  format: discFormat("format").notNull(),
  copies: integer("copies").notNull().default(1),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  discsPerMonth: integer("discs_per_month").notNull(),
  atATime: integer("at_a_time").notNull(),
  ordersPerMonth: integer("orders_per_month").notNull(),
  popular: boolean("popular").notNull().default(false),
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    status: subscriptionStatus("status").notNull().default("active"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    currentPeriodEnd: timestamp("current_period_end"),
  },
  (t) => [index("subscriptions_user_id_idx").on(t.userId), uniqueIndex("subscriptions_stripe_subscription_id_idx").on(t.stripeSubscriptionId)],
);

export const queueItems = pgTable("queue_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  discId: uuid("disc_id")
    .notNull()
    .references(() => discs.id),
  position: integer("position").notNull(),
});

export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    status: shipmentStatus("status").notNull().default("queued"),
    priority: boolean("priority").notNull().default(false),
    shippedAt: timestamp("shipped_at"),
    returnedAt: timestamp("returned_at"),
  },
  (t) => [index("shipments_user_id_idx").on(t.userId)],
);

export const shipmentDiscs = pgTable(
  "shipment_discs",
  {
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id),
    discId: uuid("disc_id")
      .notNull()
      .references(() => discs.id),
  },
  (t) => [primaryKey({ columns: [t.shipmentId, t.discId] })],
);

/** Hashed, expiring, single-use password reset tokens. The raw token is never stored. */
export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("password_reset_tokens_token_hash_idx").on(t.tokenHash), index("password_reset_tokens_user_id_idx").on(t.userId)],
);

/** One billing address and one shipping address per member. */
export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: addressKind("kind").notNull(),
    fullName: text("full_name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    region: text("region").notNull(),
    postalCode: text("postal_code").notNull(),
    country: text("country").notNull().default("US"),
    phone: text("phone"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("addresses_user_id_kind_idx").on(t.userId, t.kind)],
);

/** Card display data only. The full card number is never stored. */
export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stripePaymentMethodId: text("stripe_payment_method_id").notNull(),
    brand: text("brand").notNull(),
    last4: text("last4").notNull(),
    expMonth: integer("exp_month").notNull(),
    expYear: integer("exp_year").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("payment_methods_user_id_idx").on(t.userId),
    uniqueIndex("payment_methods_user_stripe_idx").on(t.userId, t.stripePaymentMethodId),
  ],
);

/** Stripe event ids already applied. Retries of the same id do not run again. */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

/** Private local reset delivery. Not returned by a public route. */
export const passwordResetOutbox = pgTable(
  "password_reset_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    resetPath: text("reset_path").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    /** Set when the email provider accepted the message. Null while unsent or when no provider is configured. */
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
    attempts: integer("attempts").notNull().default(0),
    /** Provider error text only. Never contains the token or link. */
    lastError: text("last_error"),
  },
  (t) => [index("password_reset_outbox_user_created_idx").on(t.userId, t.createdAt)],
);

/** One rental line per member, title, and format. The price is always zero. */
export const cartLines = pgTable(
  "cart_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    format: discFormat("format").notNull(),
    priceCents: integer("price_cents").notNull().default(0),
  },
  (t) => [
    uniqueIndex("cart_lines_member_slug_format_idx").on(t.memberId, t.slug, t.format),
    index("cart_lines_member_id_idx").on(t.memberId),
    check("cart_lines_price_zero", sql`${t.priceCents} = 0`),
  ],
);

/** A placed ground rental order. It is not a shipment. */
export const rentalOrders = pgTable(
  "rental_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    shippingMethod: text("shipping_method").notNull().default("ground"),
    shippingCents: integer("shipping_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    status: text("status").notNull().default("placed"),
    shipped: boolean("shipped").notNull().default(false),
    emailSent: boolean("email_sent").notNull().default(false),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    billing: jsonb("billing").notNull(),
    delivery: jsonb("delivery").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("rental_orders_member_idempotency_idx").on(t.memberId, t.idempotencyKey),
    index("rental_orders_member_id_idx").on(t.memberId),
    uniqueIndex("rental_orders_stripe_payment_intent_idx").on(t.stripePaymentIntentId),
    check(
      "rental_orders_amount_check",
      sql`((${t.shippingMethod} = 'ground' and ${t.shippingCents} = 0 and ${t.totalCents} = 0) or (${t.shippingMethod} = 'priority' and ${t.shippingCents} = 499 and ${t.totalCents} = 499)) and ${t.status} = 'placed' and ${t.shipped} = false and ${t.emailSent} = false`,
    ),
  ],
);

export const rentalOrderLines = pgTable(
  "rental_order_lines",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => rentalOrders.id, { onDelete: "cascade" }),
    lineId: uuid("line_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    format: discFormat("format").notNull(),
    priceCents: integer("price_cents").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.lineId] }),
    check("rental_order_lines_price_zero", sql`${t.priceCents} = 0`),
  ],
);

/** Stripe test PaymentIntent reserved for one member and checkout attempt. */
export const checkoutPayments = pgTable(
  "checkout_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    paymentIntentId: text("payment_intent_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    billing: jsonb("billing").notNull(),
    delivery: jsonb("delivery").notNull(),
    lines: jsonb("lines").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("checkout_payments_member_key_idx").on(t.memberId, t.idempotencyKey),
    uniqueIndex("checkout_payments_payment_intent_idx").on(t.paymentIntentId),
  ],
);
