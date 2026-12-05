CREATE TABLE "card_scan" (
	"card_id" uuid PRIMARY KEY NOT NULL,
	"last_scanned_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hot_deal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"grade_key" text NOT NULL,
	"diff_pct" double precision NOT NULL,
	"total_eur" numeric(12, 2) NOT NULL,
	"reference_eur" numeric(12, 2) NOT NULL,
	"reference_source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hot_deal_listing_id_unique" UNIQUE("listing_id")
);
--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "hot_deal_id" uuid;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "kind" text DEFAULT 'watch' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "listing_id" uuid;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "card_id" uuid;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "data" jsonb;--> statement-breakpoint
ALTER TABLE "card_scan" ADD CONSTRAINT "card_scan_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_deal" ADD CONSTRAINT "hot_deal_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hot_deal" ADD CONSTRAINT "hot_deal_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hot_deal_created_idx" ON "hot_deal" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_hot_deal_id_hot_deal_id_fk" FOREIGN KEY ("hot_deal_id") REFERENCES "public"."hot_deal"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_hot_deal_uq" ON "notification" USING btree ("user_id","hot_deal_id");