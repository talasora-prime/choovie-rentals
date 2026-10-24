import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { closeDb, db } from "../../src/db";
import { addresses, cartLines, checkoutPayments, passwordResetOutbox, passwordResetTokens, paymentMethods, queueItems, rentalOrderLines, rentalOrders, shipments, stripeEvents, subscriptions, users } from "../../src/db/schema";

export async function migrateLoginDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const parsed = new URL(url);
  if (parsed.port === "5432" || parsed.pathname === "/choovie") {
    throw new Error("Refusing to migrate the shared database.");
  }
  const sql = postgres(url, { max: 1 });
  await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  await sql.end({ timeout: 1 });
}

export async function emptyAccountTables() {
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
  await db().delete(shipments);
  await db().delete(users);
}

export async function finishDatabase() {
  await closeDb();
}
