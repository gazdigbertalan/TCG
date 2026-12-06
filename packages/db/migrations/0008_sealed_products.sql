CREATE TYPE "public"."product_kind" AS ENUM('booster_box', 'etb', 'booster_bundle', 'booster_pack');--> statement-breakpoint
CREATE TABLE "product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" text NOT NULL,
	"set_id" uuid NOT NULL,
	"kind" "product_kind" NOT NULL,
	"name" text NOT NULL,
	"name_normalized" text NOT NULL,
	"catalog_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_catalog_key_unique" UNIQUE("catalog_key")
);
--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_set_id_card_set_id_fk" FOREIGN KEY ("set_id") REFERENCES "public"."card_set"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_set_idx" ON "product" USING btree ("set_id");--> statement-breakpoint
CREATE INDEX "product_name_trgm_idx" ON "product" USING gin ("name_normalized" gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listing_product_idx" ON "listing" USING btree ("product_id");