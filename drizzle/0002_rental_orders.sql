CREATE TABLE "password_reset_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"reset_path" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cart_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"format" "disc_format" NOT NULL,
	"price_cents" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rental_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"shipping_method" text DEFAULT 'ground' NOT NULL,
	"shipping_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'placed' NOT NULL,
	"shipped" boolean DEFAULT false NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"billing" jsonb NOT NULL,
	"delivery" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rental_order_lines" (
	"order_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"format" "disc_format" NOT NULL,
	"price_cents" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rental_order_lines_order_id_line_id_pk" PRIMARY KEY("order_id","line_id")
);
--> statement-breakpoint
ALTER TABLE "password_reset_outbox" ADD CONSTRAINT "password_reset_outbox_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD CONSTRAINT "rental_order_lines_order_id_rental_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."rental_orders"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "password_reset_outbox_user_created_idx" ON "password_reset_outbox" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "cart_lines_member_slug_format_idx" ON "cart_lines" USING btree ("member_id","slug","format");
--> statement-breakpoint
CREATE INDEX "cart_lines_member_id_idx" ON "cart_lines" USING btree ("member_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "rental_orders_member_idempotency_idx" ON "rental_orders" USING btree ("member_id","idempotency_key");
--> statement-breakpoint
CREATE INDEX "rental_orders_member_id_idx" ON "rental_orders" USING btree ("member_id");
--> statement-breakpoint
ALTER TABLE "cart_lines" ADD CONSTRAINT "cart_lines_price_zero" CHECK ("price_cents" = 0);
--> statement-breakpoint
ALTER TABLE "rental_order_lines" ADD CONSTRAINT "rental_order_lines_price_zero" CHECK ("price_cents" = 0);
--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_ground_free" CHECK ("shipping_method" = 'ground' and "shipping_cents" = 0 and "total_cents" = 0 and "status" = 'placed' and "shipped" = false and "email_sent" = false);
