-- Physical discs, boxes, returns, fees, discount codes, staff and the email outbox.
-- The shipments tables were never written to by the app. boxes replaces them.
DROP TABLE "shipment_discs";
--> statement-breakpoint
DROP TABLE "shipments";
--> statement-breakpoint
DROP TYPE "public"."shipment_status";
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "boxes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" serial NOT NULL,
	"member_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"plan_slug" text NOT NULL,
	"orders_needed" integer DEFAULT 2 NOT NULL,
	"discs_per_order" integer NOT NULL,
	"ship_single" boolean DEFAULT false NOT NULL,
	"single_requested_at" timestamp with time zone,
	"service" text DEFAULT 'ground' NOT NULL,
	"tracking_number" text,
	"return_tracking_number" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	"packed_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"return_scanned_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "boxes_status_check" CHECK ("boxes"."status" in ('open', 'ready', 'packed', 'shipped', 'delivered', 'returning', 'closed', 'cancelled')),
	CONSTRAINT "boxes_service_check" CHECK ("boxes"."service" in ('ground', 'priority')),
	CONSTRAINT "boxes_orders_needed_check" CHECK ("boxes"."orders_needed" between 1 and 2),
	CONSTRAINT "boxes_shipped_check" CHECK ("boxes"."status" not in ('shipped', 'delivered', 'returning') or ("boxes"."shipped_at" is not null and "boxes"."tracking_number" is not null)),
	CONSTRAINT "boxes_delivered_check" CHECK ("boxes"."status" <> 'delivered' or "boxes"."delivered_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "disc_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"disc_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"note" text,
	"preview_data" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disc_copies_status_check" CHECK ("disc_copies"."status" in ('available', 'reserved', 'out', 'damaged', 'lost', 'sold', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "disc_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"copy_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"replacement_copy_id" uuid,
	"replacement_box_id" uuid,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disc_issues_status_check" CHECK ("disc_issues"."status" in ('open', 'replacing', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "discount_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"percent_off" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"max_uses" integer,
	"uses" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discount_codes_upper_check" CHECK ("discount_codes"."code" = upper("discount_codes"."code")),
	CONSTRAINT "discount_codes_percent_check" CHECK ("discount_codes"."percent_off" between 1 and 100),
	CONSTRAINT "discount_codes_uses_check" CHECK ("discount_codes"."uses" >= 0 and ("discount_codes"."max_uses" is null or "discount_codes"."uses" <= "discount_codes"."max_uses"))
);
--> statement-breakpoint
CREATE TABLE "discount_redemptions" (
	"code_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"redeemed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discount_redemptions_code_id_member_id_pk" PRIMARY KEY("code_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid,
	"to_address" text NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedupe_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "email_outbox_status_check" CHECK ("email_outbox"."status" in ('queued', 'held', 'sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "fees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"box_id" uuid,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"reason" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone,
	"charged_at" timestamp with time zone,
	"payment_id" uuid,
	CONSTRAINT "fees_kind_check" CHECK ("fees"."kind" in ('label', 'replacement', 'damage')),
	CONSTRAINT "fees_status_check" CHECK ("fees"."status" in ('pending', 'notified', 'charged', 'waived', 'failed')),
	CONSTRAINT "fees_amount_check" CHECK ("fees"."amount_cents" > 0),
	CONSTRAINT "fees_notice_first_check" CHECK ("fees"."status" <> 'charged' or ("fees"."notified_at" is not null and "fees"."charged_at" >= "fees"."notified_at"))
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"for_day" date NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"result" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text NOT NULL,
	"gateway" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"reference" text,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rental_orders" DROP CONSTRAINT "rental_orders_amount_check";
--> statement-breakpoint
ALTER TABLE "discs" DROP COLUMN "copies";
--> statement-breakpoint
ALTER TABLE "rental_orders" DROP COLUMN "shipped";
--> statement-breakpoint
ALTER TABLE "rental_orders" DROP COLUMN "email_sent";
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "sort_name" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "tagline" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "director" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "cast_names" text[] DEFAULT '{}' NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "label" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "trailer_url" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "reviews_url" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "series_slug" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "series_name" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "season_number" integer;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "disc_number" integer;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "episodes" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "tmdb_id" integer;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "imdb_id" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "tvdb_id" integer;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "poster_key" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "poster_color" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "backdrop_key" text;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "popularity" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "source" text DEFAULT 'repo' NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "added_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "discs" ADD COLUMN "features" text[] DEFAULT '{}' NOT NULL;
--> statement-breakpoint
ALTER TABLE "discs" ADD COLUMN "replacement_cents" integer DEFAULT 2499 NOT NULL;
--> statement-breakpoint
ALTER TABLE "discs" ADD COLUMN "preview_data" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "current_period_start" timestamp;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "orders_counted_from" timestamp;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "gateway" text DEFAULT 'stripe' NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "created_at" timestamp DEFAULT now() NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'member' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "session_version" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD COLUMN "box_id" uuid;
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD COLUMN "slot" integer;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD COLUMN "disc_id" uuid;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD COLUMN "copy_id" uuid;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD COLUMN "packed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD COLUMN "checked_in_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD COLUMN "condition" text;
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "boxes" ADD CONSTRAINT "boxes_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "disc_copies" ADD CONSTRAINT "disc_copies_disc_id_discs_id_fk" FOREIGN KEY ("disc_id") REFERENCES "public"."discs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "disc_issues" ADD CONSTRAINT "disc_issues_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "disc_issues" ADD CONSTRAINT "disc_issues_copy_id_disc_copies_id_fk" FOREIGN KEY ("copy_id") REFERENCES "public"."disc_copies"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "disc_issues" ADD CONSTRAINT "disc_issues_replacement_copy_id_disc_copies_id_fk" FOREIGN KEY ("replacement_copy_id") REFERENCES "public"."disc_copies"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "disc_issues" ADD CONSTRAINT "disc_issues_replacement_box_id_boxes_id_fk" FOREIGN KEY ("replacement_box_id") REFERENCES "public"."boxes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discount_redemptions" ADD CONSTRAINT "discount_redemptions_code_id_discount_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."discount_codes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "discount_redemptions" ADD CONSTRAINT "discount_redemptions_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fees" ADD CONSTRAINT "fees_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "fees" ADD CONSTRAINT "fees_box_id_boxes_id_fk" FOREIGN KEY ("box_id") REFERENCES "public"."boxes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Films and shows the first team invented for layout. They must never reach a visitor.
UPDATE "titles" SET "hidden" = true WHERE "slug" IN ('night-harbor', 'paper-moons', 'the-long-field', 'signal', 'glasshouse')
  OR "slug" ~ '^(after-hours-unit|glass-orchard|harbor-desk|low-tide-club|northline|paper-static|scout-saturday|yard-birds)-s[0-9]+-d[0-9]+';
--> statement-breakpoint
DELETE FROM "discs" d USING "titles" t WHERE d."title_id" = t."id" AND t."hidden"
  AND NOT EXISTS (SELECT 1 FROM "queue_items" q WHERE q."disc_id" = d."id");
--> statement-breakpoint
DELETE FROM "titles" t WHERE t."hidden" AND NOT EXISTS (SELECT 1 FROM "discs" d WHERE d."title_id" = t."id");
--> statement-breakpoint
UPDATE "titles" SET "synopsis" = NULL WHERE "synopsis" LIKE 'Sample %';
--> statement-breakpoint
UPDATE "titles" SET "rating" = NULL WHERE "rating" = 'Not in this sample';
--> statement-breakpoint
UPDATE "titles" SET "sort_name" = regexp_replace(lower("name"), '^(the|a|an) ', '');
--> statement-breakpoint
-- Unique indexes below need one row per pair.
DELETE FROM "queue_items" a USING "queue_items" b WHERE a."user_id" = b."user_id" AND a."disc_id" = b."disc_id" AND a."ctid" > b."ctid";
--> statement-breakpoint
UPDATE "queue_items" q SET "disc_id" = k."keep" FROM (SELECT "id", first_value("id") OVER (PARTITION BY "title_id", "format" ORDER BY "id") AS "keep" FROM "discs") k WHERE q."disc_id" = k."id" AND k."id" <> k."keep";
--> statement-breakpoint
DELETE FROM "discs" d USING (SELECT "id", first_value("id") OVER (PARTITION BY "title_id", "format" ORDER BY "id") AS "keep" FROM "discs") k WHERE d."id" = k."id" AND k."id" <> k."keep";
--> statement-breakpoint
UPDATE "subscriptions" s SET "status" = 'cancelled' WHERE s."status" IN ('active', 'paused')
  AND EXISTS (SELECT 1 FROM "subscriptions" n WHERE n."user_id" = s."user_id" AND n."status" IN ('active', 'paused') AND (coalesce(n."current_period_end", 'epoch'), n."id") > (coalesce(s."current_period_end", 'epoch'), s."id"));
--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at");
--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "boxes_number_idx" ON "boxes" USING btree ("number");
--> statement-breakpoint
CREATE INDEX "boxes_member_idx" ON "boxes" USING btree ("member_id","status");
--> statement-breakpoint
CREATE INDEX "boxes_status_idx" ON "boxes" USING btree ("status");
--> statement-breakpoint
CREATE UNIQUE INDEX "disc_copies_code_idx" ON "disc_copies" USING btree ("code");
--> statement-breakpoint
CREATE INDEX "disc_copies_disc_status_idx" ON "disc_copies" USING btree ("disc_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX "disc_issues_line_idx" ON "disc_issues" USING btree ("line_id");
--> statement-breakpoint
CREATE INDEX "disc_issues_status_idx" ON "disc_issues" USING btree ("status");
--> statement-breakpoint
CREATE UNIQUE INDEX "discount_codes_code_idx" ON "discount_codes" USING btree ("code");
--> statement-breakpoint
CREATE UNIQUE INDEX "email_outbox_dedupe_idx" ON "email_outbox" USING btree ("dedupe_key");
--> statement-breakpoint
CREATE INDEX "email_outbox_status_idx" ON "email_outbox" USING btree ("status","created_at");
--> statement-breakpoint
CREATE INDEX "email_outbox_member_idx" ON "email_outbox" USING btree ("member_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "fees_once_idx" ON "fees" USING btree ("kind","subject");
--> statement-breakpoint
CREATE INDEX "fees_member_idx" ON "fees" USING btree ("member_id");
--> statement-breakpoint
CREATE INDEX "fees_status_idx" ON "fees" USING btree ("status");
--> statement-breakpoint
CREATE INDEX "job_runs_job_idx" ON "job_runs" USING btree ("job","started_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "payments_key_idx" ON "payments" USING btree ("idempotency_key");
--> statement-breakpoint
CREATE INDEX "payments_member_idx" ON "payments" USING btree ("member_id","created_at");
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_box_id_boxes_id_fk" FOREIGN KEY ("box_id") REFERENCES "public"."boxes"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD CONSTRAINT "rental_order_lines_disc_id_discs_id_fk" FOREIGN KEY ("disc_id") REFERENCES "public"."discs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD CONSTRAINT "rental_order_lines_copy_id_disc_copies_id_fk" FOREIGN KEY ("copy_id") REFERENCES "public"."disc_copies"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "titles_listing_idx" ON "titles" USING btree ("kind","coming_soon","hidden","added_at");
--> statement-breakpoint
CREATE INDEX "titles_sort_name_idx" ON "titles" USING btree ("sort_name");
--> statement-breakpoint
CREATE INDEX "titles_series_idx" ON "titles" USING btree ("series_slug","season_number","disc_number");
--> statement-breakpoint
CREATE UNIQUE INDEX "discs_title_format_idx" ON "discs" USING btree ("title_id","format");
--> statement-breakpoint
CREATE UNIQUE INDEX "queue_items_user_disc_idx" ON "queue_items" USING btree ("user_id","disc_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_one_live_idx" ON "subscriptions" USING btree ("user_id") WHERE "subscriptions"."status" in ('active', 'paused');
--> statement-breakpoint
CREATE UNIQUE INDEX "rental_orders_box_slot_idx" ON "rental_orders" USING btree ("box_id","slot") WHERE "rental_orders"."status" = 'placed';
--> statement-breakpoint
CREATE INDEX "rental_order_lines_copy_idx" ON "rental_order_lines" USING btree ("copy_id");
--> statement-breakpoint
ALTER TABLE "discs" ADD CONSTRAINT "discs_replacement_check" CHECK ("discs"."replacement_cents" >= 0);
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("users"."role" in ('member', 'staff', 'admin'));
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_status_check" CHECK ("rental_orders"."status" in ('placed', 'cancelled'));
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_slot_check" CHECK ("rental_orders"."slot" is null or "rental_orders"."slot" between 1 and 2);
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_amount_check" CHECK (("rental_orders"."shipping_method" = 'ground' and "rental_orders"."shipping_cents" = 0 and "rental_orders"."total_cents" = 0) or ("rental_orders"."shipping_method" = 'priority' and "rental_orders"."shipping_cents" in (0, 499) and "rental_orders"."total_cents" = "rental_orders"."shipping_cents"));
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD CONSTRAINT "rental_order_lines_condition_check" CHECK ("rental_order_lines"."condition" is null or "rental_order_lines"."condition" in ('ok', 'damaged', 'damaged_reported', 'lost', 'purchased'));
