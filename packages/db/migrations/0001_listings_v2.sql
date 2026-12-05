CREATE TABLE "listing_fetch" (
	"query_hash" text NOT NULL,
	"marketplace_id" text NOT NULL,
	"query" text NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"result_count" integer DEFAULT 0 NOT NULL,
	"error" text,
	CONSTRAINT "listing_fetch_query_hash_marketplace_id_pk" PRIMARY KEY("query_hash","marketplace_id")
);
--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN "language" char(2) DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN "exclusion" text;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN "demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "listing_fetch" ADD CONSTRAINT "listing_fetch_marketplace_id_marketplace_id_fk" FOREIGN KEY ("marketplace_id") REFERENCES "public"."marketplace"("id") ON DELETE no action ON UPDATE no action;