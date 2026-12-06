CREATE TYPE "public"."card_condition" AS ENUM('nm', 'lp', 'played');--> statement-breakpoint
CREATE TABLE "collection_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"grade_key" text DEFAULT 'raw' NOT NULL,
	"condition" "card_condition",
	"quantity" integer DEFAULT 1 NOT NULL,
	"purchase_price" numeric(12, 2),
	"purchase_currency" char(3),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "collection_item" ADD CONSTRAINT "collection_item_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_item" ADD CONSTRAINT "collection_item_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_user_idx" ON "collection_item" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "collection_item_uq" ON "collection_item" USING btree ("user_id","card_id","grade_key","condition");