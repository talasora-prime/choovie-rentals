// Postgres tables for titles, discs, plans, queues and shipments (the Framework and theme card's data list).
import { sql } from "drizzle-orm";
import { boolean, check, customType, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { BoxStatus, CopyStatus, DiscCondition, EmailKind, FeeKind, FeeStatus, UserRole } from "@/lib/rentals/types";

/** Every moment in the rental rules is stored with a time zone. */
const moment = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const titleKind = pgEnum("title_kind", ["movie", "show"]);
export const discFormat = pgEnum("disc_format", ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"]);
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
    /** Staff open /staff. Only an admin changes roles. Never set from a public form. */
    role: text("role").$type<UserRole>().notNull().default("member"),
    /** Raised to sign a member out everywhere, for example after a password change. */
    sessionVersion: integer("session_version").notNull().default(0),
    /** When the member opened the link we sent to this address. A new address starts at null again. */
    emailConfirmedAt: moment("email_confirmed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_username_lower_idx").on(sql`lower(${t.username})`),
    uniqueIndex("users_stripe_customer_id_idx").on(t.stripeCustomerId),
    check("users_role_check", sql`${t.role} in ('member', 'staff', 'admin')`),
    check(
      "users_selected_plan_slug_check",
      sql`${t.selectedPlanSlug} is null or ${t.selectedPlanSlug} in ('cinematic-gold', 'masterpiece', 'infinite')`,
    ),
  ],
);

/** One catalog entry: a film, or one disc of a TV season (Choovie lists TV one disc per product). */
export const titles = pgTable(
  "titles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** Name without a leading article, lower case, for A to Z order. */
    sortName: text("sort_name").notNull().default(""),
    kind: titleKind("kind").notNull().default("movie"),
    year: integer("year"),
    tagline: text("tagline"),
    synopsis: text("synopsis"),
    rating: text("rating"),
    runtimeMinutes: integer("runtime_minutes"),
    genres: text("genres").array().notNull().default([]),
    director: text("director"),
    cast: text("cast_names").array().notNull().default([]),
    /** Boutique label, such as Criterion or Arrow. */
    label: text("label"),
    trailerUrl: text("trailer_url"),
    reviewsUrl: text("reviews_url"),
    /** TV only. seriesSlug groups the discs of one show. */
    seriesSlug: text("series_slug"),
    seriesName: text("series_name"),
    seasonNumber: integer("season_number"),
    discNumber: integer("disc_number"),
    episodes: text("episodes"),
    tmdbId: integer("tmdb_id"),
    imdbId: text("imdb_id"),
    tvdbId: integer("tvdb_id"),
    /** File stem of our own sized copies, see src/lib/media.ts. A title without one is never listed publicly. */
    posterKey: text("poster_key"),
    /** Dark colour taken from the poster. White text on it passes AA. Used for the spine and while loading. */
    posterColor: text("poster_color"),
    backdropKey: text("backdrop_key"),
    popularity: integer("popularity").notNull().default(0),
    /** Disc release date. */
    releaseDate: timestamp("release_date"),
    comingSoon: boolean("coming_soon").notNull().default(false),
    /** Hidden titles stay for order history but are not listed, searched or rentable. */
    hidden: boolean("hidden").notNull().default(false),
    /** Where the facts came from: "repo", "tmdb" or "choovie". */
    source: text("source").notNull().default("repo"),
    addedAt: moment("added_at").notNull().defaultNow(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("titles_listing_idx").on(t.kind, t.comingSoon, t.hidden, t.addedAt),
    index("titles_sort_name_idx").on(t.sortName),
    index("titles_series_idx").on(t.seriesSlug, t.seasonNumber, t.discNumber),
  ],
);

/**
 * Posters that staff uploaded, in every size and type /media/p serves. They live here and not on the disk, so the daily backup holds
 * them and a new release cannot lose them. Posters of the catalog import stay files in MEDIA_DIR.
 */
export const uploadedPosters = pgTable(
  "uploaded_posters",
  {
    /** titles.posterKey. The hash of the picture is part of it. */
    key: text("key").notNull(),
    width: integer("width").notNull(),
    type: text("type").$type<"avif" | "webp">().notNull(),
    body: bytes("body").notNull(),
    createdAt: moment("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.key, t.width, t.type] }), check("uploaded_posters_type_check", sql`${t.type} in ('avif', 'webp')`)],
);

/** One rentable product: a title in one format. The physical copies are in disc_copies. */
export const discs = pgTable(
  "discs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    titleId: uuid("title_id")
      .notNull()
      .references(() => titles.id),
    format: discFormat("format").notNull(),
    /** Sound and dynamic range, such as "Dolby Atmos" or "HDR10". */
    features: text("features").array().notNull().default([]),
    /** Current replacement cost. Charged on day 60 and for unreported damage. */
    replacementCents: integer("replacement_cents").notNull().default(2499),
    /** Format, features or cost are our starter data, not a fact about Choovie's shelf. Shown to staff only. */
    previewData: boolean("preview_data").notNull().default(true),
  },
  (t) => [
    uniqueIndex("discs_title_format_idx").on(t.titleId, t.format),
    check("discs_replacement_check", sql`${t.replacementCents} >= 0`),
  ],
);

/** One physical disc on the shelf. Its code is printed on the sleeve and scanned when packing and checking in. */
export const discCopies = pgTable(
  "disc_copies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    discId: uuid("disc_id")
      .notNull()
      .references(() => discs.id),
    code: text("code").notNull(),
    status: text("status").$type<CopyStatus>().notNull().default("available"),
    note: text("note"),
    previewData: boolean("preview_data").notNull().default(true),
    createdAt: moment("created_at").notNull().defaultNow(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("disc_copies_code_idx").on(t.code),
    index("disc_copies_disc_status_idx").on(t.discId, t.status),
    check("disc_copies_status_check", sql`${t.status} in ('available', 'reserved', 'out', 'damaged', 'lost', 'sold', 'retired')`),
  ],
);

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
    currentPeriodStart: timestamp("current_period_start"),
    currentPeriodEnd: timestamp("current_period_end"),
    /** Cancel takes effect at the end of the paid month. The status stays active until then. */
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    /** Orders placed since this moment count toward the month. Moves at renewal and at a plan change. */
    ordersCountedFrom: timestamp("orders_counted_from"),
    /** "stripe" or "preview". Preview subscriptions renew in the scheduled job without a card. */
    gateway: text("gateway").notNull().default("stripe"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("subscriptions_user_id_idx").on(t.userId),
    // One live plan per member, also when two requests arrive together.
    uniqueIndex("subscriptions_one_live_idx").on(t.userId).where(sql`${t.status} in ('active', 'paused')`),
    uniqueIndex("subscriptions_stripe_subscription_id_idx").on(t.stripeSubscriptionId),
  ],
);

export const queueItems = pgTable(
  "queue_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    discId: uuid("disc_id")
      .notNull()
      .references(() => discs.id),
    position: integer("position").notNull(),
  },
  (t) => [uniqueIndex("queue_items_user_disc_idx").on(t.userId, t.discId)],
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

/**
 * One shipment out and back. It holds two orders (one, if staff ship a single order at the member's request).
 * open -> ready -> packed -> shipped -> delivered -> returning -> closed. See docs/CONTRACTS.md.
 */
export const boxes = pgTable(
  "boxes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Short number people can read out, shown as "Box 1042". */
    number: serial("number").notNull(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").$type<BoxStatus>().notNull().default("open"),
    planSlug: text("plan_slug").notNull(),
    /** Copied from the plan when the box opens, so a later plan change does not alter it. */
    ordersNeeded: integer("orders_needed").notNull().default(2),
    discsPerOrder: integer("discs_per_order").notNull(),
    /** Staff may send one order alone when the member asks. */
    shipSingle: boolean("ship_single").notNull().default(false),
    singleRequestedAt: moment("single_requested_at"),
    service: text("service").notNull().default("ground"),
    trackingNumber: text("tracking_number"),
    returnTrackingNumber: text("return_tracking_number"),
    openedAt: moment("opened_at").notNull().defaultNow(),
    readyAt: moment("ready_at"),
    packedAt: moment("packed_at"),
    shippedAt: moment("shipped_at"),
    deliveredAt: moment("delivered_at"),
    /** First USPS scan of the return package. Ends the pause on new shipments. */
    returnScannedAt: moment("return_scanned_at"),
    closedAt: moment("closed_at"),
  },
  (t) => [
    uniqueIndex("boxes_number_idx").on(t.number),
    index("boxes_member_idx").on(t.memberId, t.status),
    index("boxes_status_idx").on(t.status),
    check("boxes_status_check", sql`${t.status} in ('open', 'ready', 'packed', 'shipped', 'delivered', 'returning', 'closed', 'cancelled')`),
    check("boxes_service_check", sql`${t.service} in ('ground', 'priority')`),
    check("boxes_orders_needed_check", sql`${t.ordersNeeded} between 1 and 2`),
    check("boxes_shipped_check", sql`${t.status} not in ('shipped', 'delivered', 'returning') or (${t.shippedAt} is not null and ${t.trackingNumber} is not null)`),
    check("boxes_delivered_check", sql`${t.status} <> 'delivered' or ${t.deliveredAt} is not null`),
  ],
);

/** A placed rental order. It travels in a box together with a second order. */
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
    /** "placed" or "cancelled". Shipping progress lives on the box. */
    status: text("status").notNull().default("placed"),
    boxId: uuid("box_id").references(() => boxes.id),
    /** 1 or 2: the place of this order in its box. */
    slot: integer("slot"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    billing: jsonb("billing").notNull(),
    delivery: jsonb("delivery").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("rental_orders_member_idempotency_idx").on(t.memberId, t.idempotencyKey),
    index("rental_orders_member_id_idx").on(t.memberId),
    uniqueIndex("rental_orders_stripe_payment_intent_idx").on(t.stripePaymentIntentId),
    // Two orders can never take the same place in a box, also when they arrive together.
    uniqueIndex("rental_orders_box_slot_idx").on(t.boxId, t.slot).where(sql`${t.status} = 'placed'`),
    check("rental_orders_status_check", sql`${t.status} in ('placed', 'cancelled')`),
    check("rental_orders_slot_check", sql`${t.slot} is null or ${t.slot} between 1 and 2`),
    check(
      "rental_orders_amount_check",
      sql`(${t.shippingMethod} = 'ground' and ${t.shippingCents} = 0 and ${t.totalCents} = 0) or (${t.shippingMethod} = 'priority' and ${t.shippingCents} in (0, 499) and ${t.totalCents} = ${t.shippingCents})`,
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
    discId: uuid("disc_id").references(() => discs.id),
    /** The physical copy, reserved when the order is placed. Staff may swap it for another copy of the same disc. */
    copyId: uuid("copy_id").references(() => discCopies.id),
    packedAt: moment("packed_at"),
    checkedInAt: moment("checked_in_at"),
    /** Result at check-in, or "purchased" on day 60. Null while the disc is out. */
    condition: text("condition").$type<DiscCondition>(),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.lineId] }),
    index("rental_order_lines_copy_idx").on(t.copyId),
    check("rental_order_lines_condition_check", sql`${t.condition} is null or ${t.condition} in ('ok', 'damaged', 'damaged_reported', 'lost', 'purchased')`),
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

/** A disc the member reported as damaged or unplayable. The replacement travels free in the next box. */
export const discIssues = pgTable(
  "disc_issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lineId: uuid("line_id").notNull(),
    copyId: uuid("copy_id").references(() => discCopies.id),
    note: text("note").notNull().default(""),
    status: text("status").$type<"open" | "replacing" | "closed">().notNull().default("open"),
    replacementCopyId: uuid("replacement_copy_id").references(() => discCopies.id),
    replacementBoxId: uuid("replacement_box_id").references(() => boxes.id),
    reportedAt: moment("reported_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("disc_issues_line_idx").on(t.lineId),
    index("disc_issues_status_idx").on(t.status),
    check("disc_issues_status_check", sql`${t.status} in ('open', 'replacing', 'closed')`),
  ],
);

/** A label, replacement or damage charge. The member is always emailed before the money moves. */
export const fees = pgTable(
  "fees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    boxId: uuid("box_id").references(() => boxes.id),
    kind: text("kind").$type<FeeKind>().notNull(),
    /** What the fee is for, once per thing: "box:<id>" or "line:<id>". */
    subject: text("subject").notNull(),
    reason: text("reason").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").$type<FeeStatus>().notNull().default("pending"),
    createdAt: moment("created_at").notNull().defaultNow(),
    notifiedAt: moment("notified_at"),
    chargedAt: moment("charged_at"),
    paymentId: uuid("payment_id"),
  },
  (t) => [
    uniqueIndex("fees_once_idx").on(t.kind, t.subject),
    index("fees_member_idx").on(t.memberId),
    index("fees_status_idx").on(t.status),
    check("fees_kind_check", sql`${t.kind} in ('label', 'replacement', 'damage')`),
    check("fees_status_check", sql`${t.status} in ('pending', 'notified', 'charged', 'waived', 'failed')`),
    check("fees_amount_check", sql`${t.amountCents} > 0`),
    // The rule "email before any charge", held by the database.
    check("fees_notice_first_check", sql`${t.status} <> 'charged' or (${t.notifiedAt} is not null and ${t.chargedAt} >= ${t.notifiedAt})`),
  ],
);

/** Every payment attempt. Stripe test mode, or the built-in preview gateway that moves no money. */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<"subscription" | "shipping" | "fee">().notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** What went back to the card so far. All of it: the status is "refunded". */
    refundedCents: integer("refunded_cents").notNull().default(0),
    /** started: written before the gateway is asked, so a crash can neither charge twice nor lose a charge. */
    status: text("status").$type<"started" | "succeeded" | "failed" | "refunded">().notNull(),
    gateway: text("gateway").$type<"stripe" | "preview">().notNull(),
    /** The same key never pays twice. */
    idempotencyKey: text("idempotency_key").notNull(),
    reference: text("reference"),
    description: text("description").notNull(),
    createdAt: moment("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payments_key_idx").on(t.idempotencyKey),
    index("payments_member_idx").on(t.memberId, t.createdAt),
    check("payments_refunded_check", sql`${t.refundedCents} between 0 and ${t.amountCents}`),
  ],
);

/** Discount codes such as 20OFF, for the first month of a plan. Codes are stored in upper case. */
export const discountCodes = pgTable(
  "discount_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    description: text("description").notNull().default(""),
    percentOff: integer("percent_off").notNull(),
    active: boolean("active").notNull().default(true),
    startsAt: moment("starts_at"),
    endsAt: moment("ends_at"),
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    createdAt: moment("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("discount_codes_code_idx").on(t.code),
    check("discount_codes_upper_check", sql`${t.code} = upper(${t.code})`),
    check("discount_codes_percent_check", sql`${t.percentOff} between 1 and 100`),
    check("discount_codes_uses_check", sql`${t.uses} >= 0 and (${t.maxUses} is null or ${t.uses} <= ${t.maxUses})`),
  ],
);

/** One use per member and code. */
export const discountRedemptions = pgTable(
  "discount_redemptions",
  {
    codeId: uuid("code_id")
      .notNull()
      .references(() => discountCodes.id),
    memberId: uuid("member_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    redeemedAt: moment("redeemed_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.codeId, t.memberId] })],
);

/** Every outgoing email. On the preview site nothing leaves: rows stay "held" and staff read them in /staff. */
export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id").references(() => users.id, { onDelete: "cascade" }),
    toAddress: text("to_address").notNull(),
    kind: text("kind").$type<EmailKind>().notNull(),
    /** Values for the template in src/lib/mail. */
    data: jsonb("data").notNull().default({}),
    /** The same email is never queued twice, for example "reminder:<box id>". */
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status").$type<"queued" | "held" | "sent" | "failed">().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: moment("created_at").notNull().defaultNow(),
    sentAt: moment("sent_at"),
  },
  (t) => [
    uniqueIndex("email_outbox_dedupe_idx").on(t.dedupeKey),
    index("email_outbox_status_idx").on(t.status, t.createdAt),
    index("email_outbox_member_idx").on(t.memberId),
    check("email_outbox_status_check", sql`${t.status} in ('queued', 'held', 'sent', 'failed')`),
  ],
);

/** Who did what in the staff area, and what the scheduled jobs changed (actor null). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    data: jsonb("data").notNull().default({}),
    at: moment("at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_at_idx").on(t.at), index("audit_log_entity_idx").on(t.entity, t.entityId)],
);

/** One row per run of a scheduled job. forDay stops the same day running twice. */
export const jobRuns = pgTable(
  "job_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    job: text("job").notNull(),
    forDay: date("for_day").notNull(),
    startedAt: moment("started_at").notNull().defaultNow(),
    finishedAt: moment("finished_at"),
    result: jsonb("result").notNull().default({}),
  },
  (t) => [index("job_runs_job_idx").on(t.job, t.startedAt)],
);

/** Logins that were logged out before their cookie expired. A copied cookie with this id is refused. The daily job drops old rows. */
export const endedLogins = pgTable("ended_logins", {
  /** The id src/auth.ts gives every login. It is only in the signed cookie. */
  id: uuid("id").primaryKey(),
  /** When the cookie expires by itself. */
  endsAt: moment("ends_at").notNull(),
});

/** Staff who type a code from their phone after the password. Without `confirmedAt` it is only being set up and asks for nothing. */
export const staffTwoStep = pgTable("staff_two_step", {
  memberId: uuid("member_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  /** The key of the phone app, encrypted with a key made from AUTH_SECRET. */
  secret: text("secret").notNull(),
  confirmedAt: moment("confirmed_at"),
  /** The time step of the last code, so no code works twice. */
  lastStep: integer("last_step").notNull().default(0),
  /** Hashes of the spare codes that are left. */
  spareCodes: text("spare_codes").array().notNull().default([]),
});

/** Logins that passed the second step. The daily job drops old rows. */
export const staffSecondSteps = pgTable("staff_second_steps", {
  loginId: uuid("login_id").primaryKey(),
  memberId: uuid("member_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** When the cookie of this login expires by itself. */
  endsAt: moment("ends_at").notNull(),
});

/** Shared counters for rate limits, so they survive a restart. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: moment("reset_at").notNull(),
});
