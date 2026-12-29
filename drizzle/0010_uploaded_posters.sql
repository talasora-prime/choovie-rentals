CREATE TABLE "uploaded_posters" (
	"key" text NOT NULL,
	"width" integer NOT NULL,
	"type" text NOT NULL,
	"body" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uploaded_posters_key_width_type_pk" PRIMARY KEY("key","width","type"),
	CONSTRAINT "uploaded_posters_type_check" CHECK ("uploaded_posters"."type" in ('avif', 'webp'))
);
