import { drizzle } from "drizzle-orm/postgres-js";
import { migrate as runMigrations } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { closeDb, db } from "../../src/db";
import { addresses, auditLog, cartLines, checkoutPayments, discIssues, discountCodes, discountRedemptions, emailOutbox, endedLogins, fees, payments, rateLimits, passwordResetOutbox, passwordResetTokens, paymentMethods, queueItems, rentalOrderLines, rentalOrders, boxes, stripeEvents, subscriptions, users } from "../../src/db/schema";
import { deleteDisposableTarget, migrateDisposableTarget } from "../disposable-target";

type SqlClient = ReturnType<typeof postgres>;

export async function migrateLoginDatabase<T = SqlClient>(deps?: {
  connect?: (connectionString: string) => T | Promise<T>;
  migrate?: (client: T) => Promise<void> | void;
  close?: (client: T) => Promise<void> | void;
}): Promise<void> {
  const configured = process.env.DATABASE_URL;
  await migrateDisposableTarget(configured, {
    connect: deps?.connect ?? ((connectionString) => postgres(connectionString, { max: 1 }) as T),
    migrate: deps?.migrate ?? (async (client) => {
      await runMigrations(drizzle(client as SqlClient), { migrationsFolder: "drizzle" });
    }),
    close: deps?.close ?? (async (client) => {
      await (client as SqlClient).end({ timeout: 1 });
    }),
  });
}

export async function emptyAccountTables(deleteAll?: () => Promise<void> | void): Promise<void> {
  const configured = process.env.DATABASE_URL;
  await deleteDisposableTarget(configured, deleteAll ?? deleteAccountRows);
}

export async function finishDatabase() {
  await closeDb();
}

async function deleteAccountRows() {
  await db().delete(auditLog);
  await db().delete(emailOutbox);
  await db().delete(rateLimits);
  await db().delete(endedLogins);
  await db().delete(discountRedemptions);
  await db().delete(discountCodes);
  await db().delete(discIssues);
  await db().delete(fees);
  await db().delete(payments);
  await db().delete(queueItems);
  await db().delete(checkoutPayments);
  await db().delete(rentalOrderLines);
  await db().delete(rentalOrders);
  await db().delete(cartLines);
  await db().delete(passwordResetOutbox);
  await db().delete(passwordResetTokens);
  await db().delete(addresses);
  await db().delete(paymentMethods);
  await db().delete(stripeEvents);
  await db().delete(subscriptions);
  await db().delete(boxes);
  await db().delete(users);
}
