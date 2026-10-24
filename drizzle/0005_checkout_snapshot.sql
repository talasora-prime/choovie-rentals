-- Snapshot columns for a priority PaymentIntent. Safe when the older cart migration already added them.
ALTER TABLE "checkout_payments" ADD COLUMN IF NOT EXISTS "billing" jsonb;
--> statement-breakpoint
ALTER TABLE "checkout_payments" ADD COLUMN IF NOT EXISTS "delivery" jsonb;
--> statement-breakpoint
ALTER TABLE "checkout_payments" ADD COLUMN IF NOT EXISTS "lines" jsonb;
--> statement-breakpoint
UPDATE "checkout_payments" SET "billing" = '{}'::jsonb WHERE "billing" IS NULL;
--> statement-breakpoint
UPDATE "checkout_payments" SET "delivery" = '{}'::jsonb WHERE "delivery" IS NULL;
--> statement-breakpoint
UPDATE "checkout_payments" SET "lines" = '[]'::jsonb WHERE "lines" IS NULL;
--> statement-breakpoint
ALTER TABLE "checkout_payments" ALTER COLUMN "billing" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "checkout_payments" ALTER COLUMN "delivery" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "checkout_payments" ALTER COLUMN "lines" SET NOT NULL;
