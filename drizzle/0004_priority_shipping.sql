-- Follows 0003_stripe_events. Conditional statements let a database that already
-- applied the older cart migration reach the same schema without running that SQL twice.
ALTER TABLE "rental_orders" DROP CONSTRAINT IF EXISTS "rental_orders_ground_free";
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD COLUMN IF NOT EXISTS "stripe_payment_intent_id" text;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rental_orders_amount_check'
  ) THEN
    ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_amount_check" CHECK ((
      ("shipping_method" = 'ground' AND "shipping_cents" = 0 AND "total_cents" = 0)
      OR ("shipping_method" = 'priority' AND "shipping_cents" = 499 AND "total_cents" = 499)
    ) AND "status" = 'placed' AND "shipped" = false AND "email_sent" = false);
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "rental_orders_stripe_payment_intent_idx" ON "rental_orders" USING btree ("stripe_payment_intent_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "checkout_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "member_id" uuid NOT NULL,
  "idempotency_key" text NOT NULL,
  "payment_intent_id" text NOT NULL,
  "amount_cents" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'checkout_payments_member_id_users_id_fk'
  ) THEN
    ALTER TABLE "checkout_payments" ADD CONSTRAINT "checkout_payments_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "checkout_payments_member_key_idx" ON "checkout_payments" USING btree ("member_id","idempotency_key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "checkout_payments_payment_intent_idx" ON "checkout_payments" USING btree ("payment_intent_id");
