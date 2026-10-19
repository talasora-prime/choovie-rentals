// Postgres tables for titles, discs, plans, queues and shipments (the Framework and theme card's data list).
import { boolean, integer, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const titleKind = pgEnum("title_kind", ["movie", "show"]);
export const discFormat = pgEnum("disc_format", ["4K UHD", "Blu-Ray", "Blu-Ray + Blu-Ray 3D", "DVD"]);
export const shipmentStatus = pgEnum("shipment_status", ["queued", "shipped", "returned", "lost"]);
export const subscriptionStatus = pgEnum("subscription_status", ["active", "paused", "cancelled"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  passwordHash: text("password_hash"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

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

export const subscriptions = pgTable("subscriptions", {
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
});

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

export const shipments = pgTable("shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  status: shipmentStatus("status").notNull().default("queued"),
  priority: boolean("priority").notNull().default(false),
  shippedAt: timestamp("shipped_at"),
  returnedAt: timestamp("returned_at"),
});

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
